# Xianxia TD — projeto Unity

Port do jogo web para Unity (iOS). Núcleo C# puro (`Scripts/Core`, sem UnityEngine, paridade verificada com o simulador TS: 14/15 linhas idênticas no bot de balanço, 1 diferença de arredondamento) + camada de jogo (`Scripts/Game`) construída **inteira por código** — não há cena para montar.

## Como rodar
1. Unity Hub → Unity 6 LTS → novo projeto **Universal 3D** (URP).
2. Copie `unity/XianxiaTD/Assets/` para o `Assets/` do projeto (substitua/mescle).
3. Menu **Xianxia → Gerar materiais (URP)** e **Xianxia → Configurar iOS**.
4. Abra qualquer cena (ex.: SampleScene) e dê **Play**. O `Bootstrap` cria câmera, mundo e UI sozinho.
5. Build iOS: File → Build Profiles → iOS → Build → abrir no Xcode → assinar com sua conta Apple Developer.

## Estrutura
- `Core/Data.cs`, `Core/Sim.cs` — dados e simulação determinística (testável fora da Unity: `Tests~/BalanceSim`, `dotnet run -c Release -- 30`).
- `Game/` — `World` (câmera, mapa, decoração), `Characters`/`MeshUtil` (deuses procedurais), `Views`, `Fx`, `Sfx` (sons sintetizados), `PostFx` (bloom/ACES via reflexão URP), `Hud` (IMGUI), `Save` (estrelas, compra).
- Mapas pintados: `Resources/Maps/map1..3.jpg`.

## Arte de verdade
Coloque prefabs/GLB (via glTFast) em `Resources/Models/` com nomes `tower_<id>` e `enemy_<id>` — substituem os procedurais. Veja `../docs/art-brief.md`.

## Limites conhecidos
- Escrito e compilado contra stubs da API Unity, **não executado no editor** — espere pequenos ajustes visuais no primeiro Play.
- PostFx por reflexão pode não ligar dependendo do volume URP; Editor script e URP não foram verificados.
- Compra: `Save.FullGame` é um interruptor de teste; ligar ao Unity IAP/StoreKit antes de publicar.
