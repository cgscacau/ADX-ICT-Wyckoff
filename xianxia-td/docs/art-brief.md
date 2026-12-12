# Brief de arte 3D — Xianxia TD

O jogo já funciona com personagens **procedurais** (código). Para o visual de lançamento (deuses e imortais
de dorama), a forma mais eficiente é trocar cada um por um **modelo .glb** feito por artista ou por IA 3D.
O jogo carrega os modelos sozinho: o que faltar continua procedural.

## Como plugar um modelo
1. Coloque os arquivos em `public/models/` (ex.: `public/models/sword.glb`).
2. Crie `public/models/manifest.json`:
```json
{
  "towers":  { "sword": { "url": "sword.glb", "height": 1.3 }, "thunder": { "url": "thunder.glb" } },
  "enemies": { "boss":  { "url": "boss.glb", "height": 1.9, "yaw": 90 } }
}
```
Campos opcionais: `height` (altura em tiles; padrão torres 1.25, boss 1.9), `yaw` (graus, se o modelo não olhar para +X),
`y` (ajuste de altura), `clip` (nome da animação em loop; padrão = a primeira).
3. `npm run build` — pronto. Os cartões de torre (miniaturas) usam o modelo novo automaticamente.

## Especificação técnica
- Formato **glTF 2.0 binário (.glb)**, texturas embutidas, PBR (baseColor/normal/metallic-roughness). Eixo Y para cima, **olhando para +X**, pés em y=0.
- Orçamento (iPhone): torres **≤ 15 mil triângulos**, inimigos comuns **≤ 8 mil**, boss **≤ 25 mil**; texturas **≤ 1024×1024** (boss 2048).
- Animação opcional (esqueleto): `idle` em loop para torres; `walk`/`hop` em loop para inimigos.
- Estilo: semi-realista estilizado "donghua" (Perfect World / Soul Land / Fairies Album): robes em camadas, mangas largas, fitas, cabelo longo, ornamentos dourados, brilho de qi.
- Paleta por torre: espada = azul gelo/branco; trovão = azul-índigo/dourado; lótus = branco/lilás; fornalha = laranja/ouro; formação = verde-jade/ouro.

## Lista de personagens
| id | Personagem | Descrição |
|---|---|---|
| tower `sword` | Imortal da Espada (剑仙) | Jovem imortal de manto branco-azulado, coque com grampo de jade, pose de "dedos de espada", 3–5 espadas de luz flutuando às costas. |
| tower `thunder` | Duque do Trovão (雷公) | Divindade de pele azul, bico de ave, cabelos brancos eriçados, asas de morcego, anel de tambores às costas, martelo e cinzel. |
| tower `lotus` | Fada do Lótus Gélido | Dama de manto branco, coques duplos, echarpes longas ao vento, sobre trono de lótus, esfera de gelo nas mãos. |
| tower `cauldron` | Sábio da Fornalha | Alquimista ancião de barba branca, coroa dourada (guan), espanador (fuchen), caldeirão de bronze flutuando em chamas. |
| tower `array` | Mestre das Formações | Sábio em meditação (lótus), halo dourado, anel de trigramas (bagua), taijitu no chão, feixe de luz. |
| enemy `fox` | Raposa espiritual de 3 caudas | Raposa laranja com caudas brancas luminosas. |
| enemy `wolf` | Lobo da névoa | Lobo cinza com olhos vermelhos. |
| enemy `jiangshi` | Jiangshi | Vampiro saltitante: chapéu de oficial Qing, talismã na testa, braços esticados. |
| enemy `wraith` | Espectro | Fantasma roxo translúcido de cauda longa. |
| enemy `boss` | Senhor Demônio | Armadura vermelha com ombreiras de espinhos, chifres, capa, lâmina. |

## Prompts (IA 3D: Meshy, Tripo, Rodin, Hunyuan3D…)
Use "image-to-3D" a partir de uma imagem de conceito (gere antes com um gerador de imagem, vista frontal, pose em A, fundo liso).
Exemplo (Imortal da Espada): *"Chinese xianxia immortal swordsman, white and ice-blue layered hanfu with wide sleeves, jade hairpin topknot, sword-finger pose, floating glowing flying swords behind, donghua 3D game character, full body, A-pose, neutral background, stylized PBR"*.
Peça **malha limpa** e baixe com **~10k faces** (retopologia automática); exporte `.glb`. Verifique a licença comercial do serviço (planos pagos costumam liberar uso comercial).

## Alternativa: encomenda
Peça a um artista 3D (ArtStation, Fiverr, comunidades de donghua): 5 torres + 5 inimigos, com este brief, rig simples e 1 clipe de idle/walk. Ordem de grandeza: algumas centenas de dólares por personagem de qualidade de jogo mobile.

## Mapas pintados (chão em imagem, estilo da referência)
Cada fase pode usar uma **imagem única vista de cima** como chão. No `manifest.json`:
```json
{ "maps": { "1": { "url": "map1.jpg", "hidePath": true } } }
```
- A chave é o número da fase (1, 2, 3). Arquivo em `public/models/`.
- A imagem cobre o tabuleiro de **18×9 tiles**: use proporção **2:1** (ex.: 3600×1800 ou 2048×1024), JPG/WebP.
- `hidePath: true` (padrão) esconde as lajes 3D da trilha — então **pinte a trilha na imagem** seguindo o caminho da fase (veja `LEVELS` em `src/core/data.ts`); `false` mantém as lajes por cima.
- Prompt sugerido: *"top-down orthographic view of an ancient Chinese mountain battlefield, winding stone road, pine forest, pagodas, mist, snow, painterly xianxia game map, 2:1, no UI"*. Desenhe o caminho no tabuleiro (grade 18×9) como guia de composição/ControlNet.
