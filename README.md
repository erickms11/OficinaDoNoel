# 🎄 Oficina do Noel — Toy Rush

Jogo 3D no navegador estilo **Ranch Rush** (gerenciamento de tempo + fila de cliques agendados) com visual **Animal Crossing** em **Three.js** e tema natalino de fábrica de brinquedos.

## Como rodar e testar

* **Servidor local:**
  ```bash
  python3 -m http.server 8080
  ```
  Abra `http://localhost:8080` no navegador.
* **Testes automatizados (18 testes — lógica + smoke tests 3D):**
  ```bash
  node --test tests/*.test.mjs
  ```

## Regras principais
* **100% clique + fila de ações:** clique nas estações em sequência (até 12 ações) e o duende anda sozinho com pathfinding A* evitando bancadas. Botão direito ou `ESC` limpa a fila; `Espaço` pausa.
* **Cestinha 3D:** o duende carrega 2 itens inicialmente (até 4 via upgrades na loja) dentro de uma cestinha 3D na frente do corpo.
* **Coleta de itens prontos:** quando Carpintaria, Costura ou Bancada de Montagem terminam um item, o jogador precisa clicar diretamente no **item/bolha pronto** acima da bancada para coletá-lo.
* **Buffer na Bancada de Montagem:** aceita até **6 peças** simultâneas (`MAX_BENCH_SLOTS = 6`), consome apenas os ingredientes da receita concluída e inicia automaticamente a próxima receita reservada assim que o brinquedo pronto é coletado.
* **Campanha de 7 Dias + Loja de Upgrades:** estrelas por tempo restante (Ouro `>= 25%`, Prata `>= 10%`, Bronze `> 0%`), salvamento em `localStorage`, painel de receitas clicável no canto superior direito (abre o Livro de Receitas pausando o turno) e tela de Pedidos do Dia antes de cada turno começar.

## As 10 Receitas (100% livres de ambiguidade)
* **Peças base:**
  * **Peça de Madeira** = Madeira (`wood_source`) → Carpintaria (`carpentry`)
  * **Pelúcia Base** = Tecido (`fabric_source`) → Costura (`sewing`)
* **Brinquedos (na Bancada de Montagem → entregar na Casa de Entrega):**
  1. `car` (Carrinho, Dia 1): `wood_part + paint`
  2. `bear` (Ursinho, Dia 2): `plush_part + fabric`
  3. `horse` (Cavalinho, Dia 2): `wood_part + fabric`
  4. `train` (Trenzinho, Dia 3): `2× wood_part + spring`
  5. `robot` (Robô, Dia 3): `paint + spring`
  6. `doll` (Boneca, Dia 4): `plush_part + paint`
  7. `drum` (Tamborzinho, Dia 4): `fabric + paint`
  8. `music_box` (Caixinha Musical, Dia 5): `plush_part + spring`
  9. `nutcracker` (Quebra-Nozes, Dia 5): `wood_part + plush_part`
  10. `jack_in_box` (Caixa Surpresa, Dia 6): `fabric + spring`

## Estrutura do projeto
* `index.html` / `styles.css` — Página principal, `importmap` do Three.js e HUD flutuante (placa superior com relógio, painel de receitas no topo direito, barra inferior em madeira e modais).
* `src/config.js` — Itens, 10 receitas, layout das 12 estações no grid `10×9`, campanha de 7 dias e upgrades.
* `src/iso.js` — Pathfinding A* em grid 8 direções e utilitários de projeção.
* `src/game.js` — Motor puro da simulação (sem DOM/Canvas, testável direto no Node).
* `src/models3d.js` — Modelos 3D estilizados + cenário nevado cercado por floresta de pinheiros + `GLB_OVERRIDES` / `tryAttachGLB` (auto-escala, alinhamento em `y = 0`, acabamento fosco `roughness >= 0.72` e cache via `SkeletonUtils.clone`).
* `src/renderer3d.js` — Renderizador Three.js (câmera baixa estilo Animal Crossing, sombras suaves, neve 3D, raycasting em itens prontos/estações, `AnimationMixer` do duende e overlay 2D projetado).
* `src/sprites.js` — Ícones 2D nítidos usados nas bolhas projetadas.
* `src/ui.js` / `src/audio.js` / `src/main.js` — HUD, Livro de Receitas, áudio sintetizado Web Audio API e loop principal.
* `prompts_tripo_3d.txt` — Todos os 22 prompts prontos para gerar os modelos no Tripo 3D.
* `assets/models/` — Pasta onde ficam os `.glb` gerados no Tripo 3D (carregados automaticamente pelo jogo assim que salvos com o nome correspondente).

## Pipeline 3D (Tripo 3D + Blender 5.3.0)
* **Blender instalado via Flatpak:** `flatpak run org.blender.Blender`
* Ao salvar os `.glb` em `assets/models/`, o jogo já os carrega automaticamente. Para otimizar peso (Decimate), conferir rotação frontal (`+Z`) e texturas em lote, pode-se rodar um script Python no Blender em modo headless (`flatpak run org.blender.Blender --background --python ...`).
