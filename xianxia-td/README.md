# Guardiões da Veia Espiritual (守脉者)

Tower defense de fantasia xianxia (cultivadores da China antiga). Uma seita defende a **Veia Espiritual**
contra demônios, com torres de qi, magias ("Tribulação Celestial", "Selo Gélido") e ondas de inimigos.

Stack: **TypeScript + Three.js (campo 3D) + Phaser 3 (interface e entrada) + Vite**. Modelos, texturas e áudio 100% procedurais (sem arquivos de mídia).
Alvo final: app iOS via **Capacitor** (Android quase de graça).

## Rodar

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # produção em dist/
npm run sim      # simulador de balanceamento (bots jogam todas as fases)
```

Atalhos (desktop): `1-5` torres · `N` chamar onda · `F` velocidade · `Q` Tribulação · `W` Selo Gélido · `U` melhorar · `Espaço` pausa · `Esc` limpar seleção.

## Estrutura

| Pasta | O que tem |
|---|---|
| `src/core/data.ts` | **Todo o conteúdo**: torres, inimigos, fases e ondas (declarativo). Criar fase nova = adicionar um item em `LEVELS`. |
| `src/core/sim.ts` | Simulação pura (sem Phaser/DOM): combate, economia, ondas, magias. |
| `src/render3d.ts` | Renderizador 3D (Three.js): terreno, trilha, torres, inimigos, projéteis, efeitos, câmera e seleção de tiles por raio. |
| `src/art.ts` | Utilitários 2D da interface (estrelas). |
| `src/scenes/` | `MenuScene` (seleção de fases/estrelas) e `GameScene` (jogo, HUD, painéis). |
| `scripts/balance-sim.ts` | Bots com 5 perfis de estratégia jogam cada fase N vezes e reportam vitórias/vidas/onda. |

## Estado atual (v0.2 — fatia vertical)

- 3 fases (10/12/14 ondas), 5 torres com 3 níveis, 5 inimigos + chefe, 2 magias.
- Estrelas por fase com desbloqueio sequencial (salvo em `localStorage`).
- Alvo da torre (primeiro/mais forte/mais fraco), vender, melhorar, velocidade 1x–3x, pausa.

## Visual 3D (v0.3)

- Câmera em perspectiva inclinada, ajustada automaticamente para o campo caber na área disponível.
- Luz solar direcional com sombras suaves, hemisfério, névoa, tone mapping ACES, partículas e brilhos aditivos.
- Modelos low-poly por código: 5 torres (visual muda com o nível), 5 inimigos + chefe, portal, cristal da veia espiritual, portão torii/lanternas.
- O Phaser fica com fundo transparente por cima do canvas 3D (HUD, painéis, barras de vida, pop-ups).
- Toque no campo = raio da câmera até o plano do chão (`World3D.pick`).

## Layout responsivo (v0.2)

- O canvas usa o tamanho real da tela em **pontos CSS** e renderiza em alta densidade (`src/view.ts`: zoom de câmera = `devicePixelRatio`, texto com `resolution` injetada) — nítido em iPhone/iPad retina.
- **Telas largas (≥ 1.7:1, ex.: iPhone em paisagem):** HUD fina no topo, painel de torres/melhorias na lateral direita, campo ocupando o resto.
- **Telas ~4:3 (iPad) e desktop:** HUD no topo e painel na parte inferior.
- Todos os botões têm altura ≥ 44 pt; overlays (pausa/fim de fase) se escalam para caber em telas baixas.
- Respeita *safe areas* do iPhone (`env(safe-area-inset-*)` em `index.html`).
- Armadilha conhecida do Phaser: `Container` tem origem implícita 0.5, então a área de toque (`setInteractive`) deve ser deslocada em `(w/2, h/2)` — já tratado em `ui/widgets.ts`.

## Roadmap

1. ~~Layout responsivo para iPhone~~ ✅ feito na v0.2 (ver abaixo).
2. Mais conteúdo: mundos 2–5, novos inimigos (curandeiro, voador, escudo), torres especiais, modo infinito, desafio diário.
3. Evolução das torres com ramificações (A/B) e "heróis" cultivadores com habilidades.
4. Capacitor + iOS: haptics, Game Center, iCloud, **compra única "Jogo completo" (StoreKit 2)** — Mundo 1 grátis.
5. Arte final (ilustrações/spritesheets), música, localização (PT/EN/ZH).
6. TestFlight → App Store (ícone, screenshots, política de privacidade).

## v0.4 — Personagens e cartas
- Torres agora são **personagens** (imortais/divindades): Imortal da Espada, Duque do Trovão, Fada do Lótus Gélido, Sábio da Fornalha, Mestre das Formações (`src/characters.ts`); chefão e jiangshi usam o mesmo humanoide.
- Cartas de torre com **miniatura 3D**, nome do personagem e função (`renderTowerIcons`).
- **Pipeline de modelos .glb** (`src/models.ts`): coloque `public/models/manifest.json` + `.glb` para substituir qualquer personagem procedural. Veja `docs/art-brief.md` (especificação, lista de personagens, prompts para IA 3D/encomenda).
