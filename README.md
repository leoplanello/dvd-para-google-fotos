# DVD para Google Fotos

Painel visual para esvaziar DVDs e CDs no Google Fotos sem esforço.

1. Você coloca o disco no leitor.
2. O painel lê tudo, converte o que for DVD de vídeo e envia direto para o Google Fotos (biblioteca principal, sem álbum).
3. Quando termina, ejeta o disco, toca um aviso e mostra **"Pronto! Retire o disco e coloque o próximo"**.

Nenhuma cópia fica no computador. Fotos e vídeos são lidos do disco e enviados direto. Só os títulos de DVD de vídeo passam por um MP4 temporário, apagado logo após o envio.

## O que ele envia

| No disco | O que acontece |
|---|---|
| Fotos (jpg, png, heic, raw...) | Enviadas como estão |
| Vídeos (mp4, mov, avi, mpg, wmv, mkv...) | Enviados como estão |
| DVD de vídeo (`VIDEO_TS`) | Cada título vira um MP4 (ffmpeg) e é enviado |
| Música, documentos, outros | Ignorados |

Se o mesmo disco for colocado de novo, o painel avisa e pergunta antes de enviar (evita fotos duplicadas).
DVDs comerciais com proteção contra cópia não são suportados; DVDs caseiros funcionam.

## Instalação (ThinkPad T430, Windows)

1. **Node.js** (versão LTS): https://nodejs.org
2. **ffmpeg** (só precisa para DVD de vídeo). No PowerShell:
   ```powershell
   winget install Gyan.FFmpeg
   ```
   Ou coloque o `ffmpeg.exe` dentro da pasta `bin\` deste projeto.
3. **Credenciais do Google** (uma vez só), veja a próxima seção.
4. Dê dois cliques em `iniciar.bat`. O painel abre em http://localhost:4747. Aperte o botão ⛶ para tela cheia.

Para ver o visual sem leitor nem conta Google: `iniciar-demo.bat`.

## Credenciais do Google (uma vez só)

O painel pede ao Google só a permissão de **adicionar** itens (`photoslibrary.appendonly`). Ele não consegue ver nem apagar o que já existe na sua conta.

1. Entre em https://console.cloud.google.com e crie um projeto (ex.: "DVD para Fotos").
2. Em **APIs e serviços → Biblioteca**, ative a **Photos Library API**.
3. Em **Tela de permissão OAuth**: tipo **Externo**, preencha nome e e-mail, adicione sua conta Google como **usuário de teste** e inclua o escopo `.../auth/photoslibrary.appendonly`.
4. Para o login não expirar a cada 7 dias, clique em **Publicar app** (fica "em produção"; o Google mostra um aviso de app não verificado no login, é só seguir em "Avançado → continuar", pois o app é seu).
5. Em **Credenciais → Criar credenciais → ID do cliente OAuth**, tipo **App para computador**. Baixe o JSON.
6. Salve o arquivo como `config\credentials.json` (veja `config\credentials.example.json`).
7. Abra o painel e clique em **Entrar com o Google**.

`config\credentials.json` e `config\tokens.json` ficam fora do Git.

## Como funciona por dentro

- `src/drive.js`: vigia o leitor (PowerShell) e ejeta o disco.
- `src/scan.js`: varre o disco e agrupa os arquivos `VTS_xx_n.VOB` em títulos.
- `src/convert.js`: VOB para MP4 com ffmpeg (desentrelaça e comprime).
- `src/google.js`: login OAuth e envio pela API do Google Fotos (3 tentativas por arquivo).
- `src/engine.js`: orquestra tudo; fotos e vídeos diretos sobem 3 ao mesmo tempo, conversões uma por vez.
- `public/`: o painel (atualizado em tempo real por Server-Sent Events).
- `src/demo.js`: simulação usada pelo modo demo.

O histórico de discos (nome, data, quantidade) fica em `data\history.json`, só para detectar disco repetido.

## Limites conhecidos

- A API do Google Fotos não deixa o app apagar nem organizar o que já existe; tudo vai para a biblioteca principal.
- A data da foto vem dos metadados do arquivo (EXIF). Fotos sem EXIF ficam com a data do envio.
- Vídeos de DVD convertidos ficam com a data do envio.
- O T430 é antigo: a conversão de DVD de vídeo roda em torno de 1x a 3x o tempo real.
