# Polytank Arena

Jogo de tanques no navegador: destrua polígonos, suba de nível, evolua seu tanque e enfrente inimigos em arenas cada vez mais difíceis.

## Jogar

Abra o site do jogo (GitHub Pages) e clique em **JOGAR**.

## Jogar online com amigos (sem instalar nada)

1. Abra o site e clique em **Criar sala**. O link da sala é copiado automaticamente
   (também dá para copiar pelo botão **Copiar link**, no topo da tela).
2. Mande o link para os amigos. Eles abrem o link e clicam em **Entrar na partida**
   (ou digitam o código da sala no menu).

Quem cria a sala é o "servidor": a partida roda no navegador dele, então ele precisa
deixar o jogo aberto enquanto os outros jogam. A conexão é direta entre os navegadores
(WebRTC); o serviço gratuito PeerJS só ajuda os jogadores a se encontrarem.

## Jogar na rede local / salvar no computador

Com Python instalado, rode na pasta do jogo:

```
py server.py
```

e abra o endereço que ele mostrar. Assim os tanques e inimigos que você criar ficam
salvos no arquivo `dados-salvos.js` e quem está na mesma rede Wi‑Fi pode entrar.

## Controles

- **W A S D** / setas — mover · **Mouse** — mirar · **Clique** / **Espaço** — atirar
- **E** — tiro automático · **C** — giro automático
- **1–8** — melhorar atributos · **M + 1–8** — atributo automático
- **T** — editor de tanques e corpos · **P** — configurar partida · **G** — gerador de tanques · **I** — editor de inimigos
