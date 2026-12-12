# Guardiões da Veia Espiritual (守脉者)

Tower defense de fantasia xianxia (cultivadores da China antiga). Uma seita defende a **Veia Espiritual**
contra demônios, com torres de qi, magias ("Tribulação Celestial", "Selo Gélido") e ondas de inimigos.

Stack: **TypeScript + Phaser 3 + Vite**. Arte e áudio 100% procedurais (sem arquivos de mídia).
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
| `src/art.ts` | Desenho procedural de mapa, torres e inimigos. |
| `src/scenes/` | `MenuScene` (seleção de fases/estrelas) e `GameScene` (jogo, HUD, painéis). |
| `scripts/balance-sim.ts` | Bots com 5 perfis de estratégia jogam cada fase N vezes e reportam vitórias/vidas/onda. |

## Estado atual (v0.1 — fatia vertical)

- 3 fases (10/12/14 ondas), 5 torres com 3 níveis, 5 inimigos + chefe, 2 magias.
- Estrelas por fase com desbloqueio sequencial (salvo em `localStorage`).
- Alvo da torre (primeiro/mais forte/mais fraco), vender, melhorar, velocidade 1x–3x, pausa.

## Roadmap

1. **Layout responsivo para iPhone** (alvos de toque ≥ 44 pt; HUD/painel sobrepostos ao campo em telas largas).
2. Mais conteúdo: mundos 2–5, novos inimigos (curandeiro, voador, escudo), torres especiais, modo infinito, desafio diário.
3. Evolução das torres com ramificações (A/B) e "heróis" cultivadores com habilidades.
4. Capacitor + iOS: haptics, Game Center, iCloud, **compra única "Jogo completo" (StoreKit 2)** — Mundo 1 grátis.
5. Arte final (ilustrações/spritesheets), música, localização (PT/EN/ZH).
6. TestFlight → App Store (ícone, screenshots, política de privacidade).
