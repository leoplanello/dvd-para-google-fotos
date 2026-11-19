# DVD para Google Fotos

Coloque o DVD ou CD no leitor e tudo que tem dentro vai direto para o Google Fotos. Quando termina, o disco é ejetado e um **pop-up no canto da tela** avisa para trocar, mesmo se você estiver usando outro programa.

## Começar (3 passos)

1. **Dê dois cliques em `Instalar.exe`.** Ele instala o que faltar (Node.js e ffmpeg, pelo winget), cria o atalho **"DVD para Google Fotos"** na Área de Trabalho e pergunta se quer abrir junto com o Windows.
2. **Abra o atalho.** O painel abre numa janela própria. Na primeira vez ele guia você em dois passos: enviar o arquivo de credenciais do Google (arrastar e soltar) e entrar com a sua conta.
3. **Coloque um disco.** É só isso.

Para conhecer o visual sem leitor nem conta Google: `iniciar-demo.bat`.

> Se o Windows mostrar o aviso azul "O Windows protegeu o computador" ao abrir o `.exe`, clique em **Mais informações → Executar assim mesmo**. Os executáveis são compilados aqui mesmo, a partir de `tools\*.cs`, e não têm assinatura digital.

## O que você vê

- **Painel:** disco girando com a foto que está sendo enviada, progresso, tempo restante, lista de arquivos e histórico dos últimos discos.
- **Pop-up verde "Pronto! Troque o disco":** quando terminou tudo. Fica na tela até você fechar ou colocar o próximo disco.
- **Pop-up amarelo:** terminou com falhas, disco repetido ou falta conectar ao Google.
- **Pop-up vermelho:** não consegui ler o disco, ou o disco foi retirado antes do fim.
- O programa continua rodando em segundo plano mesmo com a janela do painel fechada, então os avisos não param. Para encerrar de vez, use o botão ⏻ no canto do painel.

## O que ele envia

| No disco | O que acontece |
|---|---|
| Fotos (jpg, png, heic, raw...) | Enviadas como estão |
| Vídeos (mp4, mov, avi, mpg, wmv, mkv...) | Enviados como estão |
| DVD de vídeo (`VIDEO_TS`) | Cada título vira um MP4 (ffmpeg) e é enviado |
| Música, documentos, outros | Ignorados |

Tudo vai para a biblioteca principal, sem álbum, e **nenhuma cópia fica no computador**. Só os títulos de DVD de vídeo passam por um MP4 temporário, apagado logo depois do envio. Se o mesmo disco entrar de novo, o painel avisa antes de enviar (evita duplicar). DVDs comerciais com proteção contra cópia não são suportados; DVDs caseiros funcionam.

## Credenciais do Google (uma vez só)

O painel pede ao Google só a permissão de **adicionar** itens (`photoslibrary.appendonly`): ele não consegue ver nem apagar o que já existe na sua conta.

1. Em https://console.cloud.google.com, crie (ou use) um projeto e ative a **Photos Library API**.
2. Em **Google Auth Platform → Acesso a dados**, adicione o escopo `https://www.googleapis.com/auth/photoslibrary.appendonly`. Em **Público**, deixe como "Em produção" para o login não expirar a cada 7 dias.
3. Em **Clientes → Criar cliente**, tipo **App para computador**. Baixe o JSON.
4. No painel (passo 1), arraste esse JSON. Ele é guardado em `config\credentials.json`, que fica fora do Git.
5. No passo 2, clique em **Entrar com o Google**. Se aparecer "app não verificado", clique em **Avançado → Acessar**. O app é seu.

O arquivo `config\tokens.json` (o login) é criado sozinho e também fica fora do Git. Em outro computador, repita o passo 5; não copie os tokens.

## Para quem mexe no código

- `src/drive.js` vigia o leitor e ejeta (PowerShell). `src/scan.js` varre o disco e agrupa `VTS_xx_n.VOB`. `src/convert.js` converte com ffmpeg. `src/google.js` faz login e envio. `src/notify.js` + `scripts/popup.ps1` fazem o pop-up. `src/engine.js` orquestra. `public/` é o painel (tempo real por SSE). `src/demo.js` é a simulação.
- `tools\Launcher.cs` e `tools\Instalar.cs` viram os `.exe` com `scripts\compilar.ps1` (usa o compilador que já vem no Windows). `scripts\gerar-icone.ps1` refaz o ícone.
- Variáveis úteis: `PORT` (padrão 4747), `SEM_POPUP=1` (desliga pop-ups), `DVD_CONFIG` (outra pasta de credenciais).
- O histórico de discos (nome, data, quantidade) fica em `data\history.json`, só para detectar disco repetido.

## Limites conhecidos

- A API do Google Fotos não deixa o app apagar nem organizar o que já existe.
- A data da foto vem do EXIF. Fotos sem EXIF e vídeos de DVD convertidos ficam com a data do envio.
- No T430 a conversão de DVD de vídeo roda em torno de 1x a 3x o tempo real.
