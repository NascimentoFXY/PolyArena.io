# Polytank Arena

Jogo de tanques no navegador: destrua polígonos, suba de nível, evolua seu tanque e enfrente inimigos em arenas cada vez mais difíceis.

## Jogar

- **No navegador:** abra o site do jogo (GitHub Pages) e clique em **JOGAR**.
- **No Windows:** baixe o `Polytank.exe` (em *Releases*) e abra com dois cliques. O jogo abre no navegador.
  Se o Windows avisar, clique em "Mais informações → Executar assim mesmo".

## Modos de jogo

Escolha no menu inicial, junto com a dificuldade dos bots (Fácil, Normal, Difícil ou Impossível):

- **Padrão** — todos contra todos, até o nível 45, sem arenas.
- **Modo Arena** — todos contra todos, até o nível 10000, com as arenas de nível à direita do mapa.
- **Arena com Times** — Azul × Vermelho com as arenas; convide jogadores para o seu time (**Y**).
- **Padrão com Times** — Azul × Vermelho, até o nível 45. Cada time nasce na sua base.
- **Dominação com Times** — 4 dominadores nos cantos do mapa: destrua um para conquistá-lo para o seu time.
  O time que dominar os 4 vence e a rodada recomeça.

Nos modos com arenas, tanques com 50 níveis ou mais de diferença não se machucam.

## Jogar online com amigos (sem instalar nada)

1. Abra o site e clique em **Criar sala**. O link da sala é copiado automaticamente
   (também dá para copiar pelo botão **Copiar link**, no topo da tela).
2. Mande o link para os amigos. Eles abrem o link e clicam em **Entrar na partida**
   (ou digitam o código da sala no menu).

Quem cria a sala é o "servidor": a partida roda no navegador dele, então ele precisa
deixar o jogo aberto enquanto os outros jogam. A conexão é direta entre os navegadores
(WebRTC); o serviço gratuito PeerJS só ajuda os jogadores a se encontrarem.

## Jogar na rede local

Abra o `Polytank.exe` (ou, com Python instalado, rode `py server.py` nesta pasta), clique em
**Hospedar partida**, e quem está na mesma rede Wi‑Fi abre o endereço que ele mostrar.

## Controles

- **W A S D** / setas — mover · **Mouse** — mirar · **Clique** / **Espaço** — atirar
- **Botão direito** — repelir drones
- **E** — tiro automático (**Shift + E** — liga/desliga torretas automáticas) · **C** — giro automático
- **1–8** — melhorar atributos · **M + 1–8** — atributo automático (**M + 0** desliga todos)
- **Y** — times e convites (Arena com Times) · **O** — autodestruição
