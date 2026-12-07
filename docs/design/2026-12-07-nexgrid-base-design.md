# NexGrid — Etapa 1: a base

Data: 07/12/2026 · Autor da conversa: Gledson (dono do produto) · Status: rascunho para aprovação

## 1. O que é e por quê

NexGrid é um sistema de **aprovação de posts de redes sociais** entre agências e os clientes delas.

Hoje as agências aprovam conteúdo pelo **WhatsApp e Google Drive**, e "fica tudo bagunçado": pedidos de ajuste se perdem na conversa, ninguém sabe qual arte é a versão atual, não fica claro o que já foi aprovado.

O Gledson já usa um protótipo (um site PHP simples em `aprovacao.31.97.25.122.sslip.io`, senha compartilhada, dados em arquivos JSON) com o cliente Vila da Madeira. Funciona, mas não é profissional: sem banco de dados, sem login por pessoa, aparência simples, um cliente só.

A ideia é **um dia vender o NexGrid para outras agências** (SaaS). A Etapa 1 constrói a base com a estrutura certa para isso, mas só a agência do Gledson vai usar no começo.

**Prazo:** nenhum (decisão do Gledson). O protótipo continua funcionando enquanto o NexGrid é construído camada por camada, completo, antes da troca.

**Sucesso da Etapa 1:** a Vila da Madeira passa a aprovar toda semana pelo NexGrid, em vez do protótipo, e o Gledson consegue cadastrar um segundo cliente com a marca dele sem mexer em código.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos da Etapa 1**
- Banco de dados de verdade e estrutura de três níveis: **agência → clientes da agência → pessoas de cada cliente**.
- Login por pessoa (detalhes na seção 5).
- **Página separada por cliente**, com a **identidade visual do cliente**.
- Painel da agência para cadastrar clientes, convidar pessoas e subir posts pela interface.
- Cliente aprova, pede ajuste (no post todo, num slide, no vídeo ou na legenda) e sugere legenda corrigida.
- Versões: a agência sobe uma nova versão depois de um ajuste; a atual fica em destaque e as antigas ficam guardadas.
- Aparência profissional, pensada primeiro para o celular, com tema claro e escuro.
- API para subir posts por script (o fluxo atual do Gledson gera os posts com o Claude e envia por script).
- Migrar a Vila da Madeira e desligar o protótipo.

**Não-objetivos da Etapa 1** (ficam para depois, ver seção 11)
- Cadastro aberto de novas agências, planos, cobrança.
- Agência usar o próprio domínio ou a própria marca no painel.
- Calendário do mês, comentários em conversa, marcação no ponto da imagem, versões lado a lado, aprovar a semana inteira num clique, avisos e lembretes por e-mail, prévia no formato do Instagram.
- Publicar nas redes sociais.
- Outros idiomas além do português.

**Anti-objetivos** (se acontecer, falhou mesmo funcionando)
- **Uma agência ou um cliente ver qualquer dado de outro.** Isolamento é inegociável.
- O cliente achar mais difícil que o WhatsApp e voltar a pedir ajuste por áudio.
- Pedido de ajuste ou aprovação sem dono, sem data, ou sem saber a que versão se refere.
- Parecer improvisado.

## 3. Pessoas e papéis

| Papel | Quem | O que faz |
|---|---|---|
| Dono da agência | Gledson | Tudo na agência dele, inclusive gerenciar equipe |
| Equipe da agência | futuros colaboradores | Gerencia clientes e posts; não gerencia a equipe |
| Pessoa do cliente | ex.: alguém da Vila da Madeira | Vê os posts do seu cliente, aprova, pede ajuste, sugere legenda |

- Ninguém se cadastra sozinho: **toda pessoa entra por convite**. O dono e a equipe convidam pessoas do cliente; o dono convida a equipe.
- A agência pode **remover o acesso** de uma pessoa a qualquer momento, e a sessão dela cai na hora.
- Uma pessoa do cliente pertence a um cliente só na Etapa 1 (decisão do Claude; simplifica e cobre o caso real).

## 4. O que cada um vê

**Painel da agência** (`app.nexgrid.com.br`, marca NexGrid)
- Visão geral: para cada cliente, quantos posts estão aguardando, com ajuste pedido e aprovados na semana atual e na próxima.
- Clientes: criar, editar a identidade (seção 6), convidar e remover pessoas.
- Posts de um cliente, por semana: criar post, subir arquivos arrastando (várias imagens e/ou um vídeo), reordenar slides, preencher data prevista, formato, título, legenda, hashtags e observação (ex.: texto do story do dia).
- Enviar para aprovação (um post, ou todos os rascunhos da semana).
- Ver o retorno do cliente e subir nova versão.
- Marcar como publicado.

**Página do cliente** (`<cliente>.nexgrid.com.br`, marca do cliente)
- Semana atual em destaque, com acesso às outras semanas.
- Cada post mostra: dia e formato, título, as artes (carrossel deslizável, vídeo tocável), legenda e hashtags, observação, situação.
- Ações: **Aprovar**; **Pedir ajuste** (escolhe o alvo: post todo / slide N / vídeo / capa / legenda, e escreve); **Sugerir legenda** (texto da legenda atual pré-preenchido para editar).
- Histórico da versão atual: quem aprovou ou pediu o quê, e quando.
- O cliente nunca vê rascunhos.

Esboço da página do cliente no celular:

```
┌──────────────────────────────┐
│ [logo do cliente]   Ana  ☾ ⋮ │
├──────────────────────────────┤
│ ‹ Semana de 07/12 ›          │
│ 3 aguardando · 1 aprovado    │
├──────────────────────────────┤
│ SEG 07/12 · REEL             │
│ Telhado plano leve ou telha… │
│ [  vídeo 9:16  ]             │
│ Legenda… mais                │
│ ● Aguardando sua aprovação   │
│ [ Aprovar ] [ Pedir ajuste ] │
├──────────────────────────────┤
│ QUA 09/12 · CARROSSEL 1/5 ›  │
│ …                            │
```

## 5. Acesso e segurança

**Pessoa do cliente:** e-mail + **código de 6 dígitos** enviado por e-mail a cada acesso. Sem senha.
- Código vale 10 minutos, uso único, no máximo 5 tentativas; depois disso, pedir novo código.
- Opção **"lembrar este aparelho por 30 dias"**: nesse aparelho, o código só é pedido de novo depois de 30 dias.

**Dono e equipe da agência:** e-mail + **senha** + **código de 6 dígitos por e-mail** (verificação em duas etapas) a cada login novo. Pode lembrar o aparelho por 30 dias também (decisão do Claude).

**Para todos:**
- Bloqueio temporário depois de várias tentativas erradas, por e-mail e por IP.
- Sessões expiram.
- **Registro de acessos**: quem entrou, quando, IP e aparelho. A agência vê o das pessoas dos seus clientes.
- Proteção padrão de formulários (CSRF), cookies seguros, HTTPS sempre.

**Isolamento entre agências e clientes**
- Todo dado pertence a uma agência; todo post, a um cliente.
- Toda leitura e escrita é filtrada pela agência e, para a pessoa do cliente, pelo cliente dela. Isso fica numa camada única de acesso a dados, não espalhado pelas telas.
- **Testes automáticos obrigatórios** provando que uma pessoa não vê dados de outro cliente nem de outra agência, inclusive arquivos.
- Arquivos (artes e vídeos) **nunca são públicos**: só são entregues a quem tem acesso, por links temporários.

## 6. Identidade de cada cliente

A agência cadastra para cada cliente:
- Nome, endereço (`<slug>.nexgrid.com.br`), logo, foto de perfil (avatar do Instagram) e @ do Instagram.
- **Cor principal** e **cor de destaque**.
- **Fonte**, escolhida de uma lista curta de fontes boas (decisão do Claude: lista curada em vez de qualquer fonte, para não quebrar a aparência).

A página do cliente (login, posts e e-mails do código) sai inteira com essa identidade. O sistema garante **legibilidade**: se a cor escolhida deixar texto ilegível, ajusta o contraste automaticamente. Funciona no tema claro e escuro.

O painel da agência usa a marca NexGrid. Na página do cliente aparece discretamente "enviado por <nome da agência>".

## 7. Ciclo de um post

```
Rascunho ──enviar──▶ Aguardando aprovação ──aprovar──▶ Aprovado ──▶ Publicado
                         │       ▲
                   pedir ajuste  │ nova versão
                         ▼       │
                       Ajuste pedido
```

- **Rascunho:** só a agência vê.
- Cada **versão** guarda as próprias artes, legenda e hashtags. Aprovação e ajustes ficam presos à versão em que foram feitos.
- Subir nova versão volta o post para "Aguardando aprovação". A anterior fica guardada e consultável.
- Se a pessoa do cliente **sugere uma legenda**, o post vai para "Ajuste pedido". A agência decide se usa a sugestão (com um clique, ela vira a legenda da nova versão).
- Se várias pessoas do cliente agirem, vale o registro de todas. A situação do post segue a ação mais recente (decisão do Claude).
- "Publicado" é marcado à mão pela agência na Etapa 1.

**Regras exatas (decisões do Claude, para o Gledson conferir):**
- **Versão enviada não muda.** Qualquer correção, até um erro de digitação, vira nova versão. Assim fica sempre claro o que exatamente foi aprovado.
- A pessoa do cliente pode **desfazer a própria aprovação** enquanto o post não estiver publicado. O post volta a "Aguardando aprovação" e o desfazer fica registrado.
- Com o post em "Ajuste pedido", outra pessoa do cliente ainda pode aprovar a mesma versão. Vale a ação mais recente, e todas ficam no histórico.
- Um post aprovado ainda pode receber pedido de ajuste (vira "Ajuste pedido").
- **Publicado fica travado** para o cliente. Só a agência pode desmarcar.

**O que cada formato aceita (decisão do Claude, espelhando o Instagram):**
- **Carrossel:** de 2 a 20 itens, misturando imagens e vídeos.
- **Foto:** 1 imagem.
- **Reel:** 1 vídeo + capa opcional.
- **Story:** um ou mais quadros, cada um imagem ou vídeo. Não tem legenda, só a observação.
- Os alvos de "pedir ajuste" saem desses itens: post todo, item N, capa, legenda.

## 8. Arquivos

- Imagens PNG/JPG/WebP até 20 MB cada; vídeo MP4 até 500 MB.
- O sistema gera **miniaturas** das imagens para as listas e mantém o original para abrir em tamanho real.
- O vídeo toca no navegador sem baixar o arquivo inteiro (streaming).
- **Vídeos não são convertidos** (decisão do Claude). A agência envia o vídeo já exportado (MP4 H.264). O sistema só reorganiza o arquivo para tocar rápido (faststart) e recusa outros formatos com uma mensagem clara. Conversão pesada não cabe no servidor atual.
- **Versões antigas ficam guardadas para sempre** (decisão do Claude). O backup dos arquivos é **incremental** (copia só o que mudou), não 14 cópias inteiras. O painel avisa quando o disco passar de 80%.
- Armazenamento num serviço de arquivos próprio (MinIO, compatível com S3) no servidor, trocável depois por um serviço de nuvem sem mudar o sistema.

## 9. Técnica (decidido)

- **Next.js com TypeScript**, um único projeto para o painel da agência, a página do cliente e a API.
- **PostgreSQL** como banco.
- **MinIO** para os arquivos.
- **E-mail:** enviado por SMTP de uma caixa `nao-responda@nexgrid.com.br` (plano Starter de e-mail da Hostinger, que o Gledson assina quando chegar a hora). O envio fica atrás de uma interface própria, para trocar depois por um serviço de e-mails automáticos sem mexer no resto.
- **Código num repositório privado no GitHub** do Gledson; o **Coolify** publica automaticamente a cada mudança.
- **Servidor:** VPS Hostinger KVM 2 já existente (31.97.25.122), com o Coolify v4.1.2. Banco, MinIO e app rodam lá.
- **Domínio:** `nexgrid.com.br`, já do Gledson, com DNS na Hostinger. `app.nexgrid.com.br` para o painel; um subdomínio por cliente.
- **API para scripts:** cada agência gera um token no painel. Com ele, cria posts, sobe arquivos e lê o retorno. Substitui o `aprovacao.py` atual (que será adaptado).
- **Backup diário** do banco e dos arquivos, guardando pelo menos 14 dias. Na Etapa 1 pode ficar no próprio servidor, com uma cópia fora dele assim que houver um destino.

**Restrições conhecidas**
- O servidor é modesto (2 vCPU, 8 GB) e já roda o Coolify. A geração de miniaturas e os uploads de vídeo não podem travar o resto.
- O Coolify gera HTTPS por subdomínio. Certificado curinga (`*.nexgrid.com.br`) depende de validação por DNS, que pode não ter suporte para a Hostinger. Se não tiver, cada novo cliente precisa do seu subdomínio cadastrado no Coolify. Na Etapa 1 isso pode ser um passo manual documentado.
- Os dados do protótipo atual devem ser migrados antes de desligá-lo: só os posts que estiverem lá na hora da migração, com arquivos e retorno. O protótipo usava senha compartilhada, então o retorno antigo entra **atribuído a "Vila da Madeira (site antigo)"**, com o nome digitado na época quando houver (decisão do Claude).
- **O e-mail é pré-requisito do lançamento.** Sem ele ninguém entra, porque todo login usa código por e-mail. Antes de ligar o NexGrid para o cliente: o Gledson assina a caixa `nao-responda@nexgrid.com.br`, os registros SPF, DKIM e DMARC são configurados no DNS, e um teste confirma que o código chega na caixa de entrada (não no spam) do Gmail e do Outlook.

## 10. Abordagens consideradas

| Abordagem | Prós | Contras |
|---|---|---|
| **A) Next.js + PostgreSQL** (escolhida) | Telas modernas e rápidas no celular; fácil aplicar a identidade de cada cliente; uma linguagem só; padrão de mercado para SaaS | Login por código e permissões montados com bibliotecas, não prontos |
| B) Laravel + PostgreSQL | Login, e-mail, filas e admin prontos; administrativo sai rápido | Experiência do cliente no celular menos fluida, a não ser somando React (duas tecnologias) |
| C) Supabase + tela por cima | Login por código e arquivos prontos | Isolamento entre agências depende de regras no banco, fáceis de errar; dependência da plataforma |

O Gledson escolheu **A**. O diferencial do NexGrid é a experiência do cliente, bonita e com a marca dele, e é onde o Next.js é mais forte.

## 11. Próximas etapas (fora desta)

- **Etapa 2:** prévia no formato do Instagram (post e grade do perfil), comentários em conversa com marcação no ponto da arte, versões lado a lado, aprovar a semana inteira, calendário do mês, avisos e lembretes por e-mail (e talvez WhatsApp).
- **Etapa 3:** cadastro aberto de agências, planos e cobrança, marca e domínio próprios da agência.

A estrutura da Etapa 1 não pode impedir nada disso. Em especial, o modelo de dados já nasce com agência como nível de cima.

## 12. Fica a critério de quem construir

Biblioteca de banco (ORM), biblioteca de login e sessão, kit de componentes visuais, organização de pastas, ferramenta de testes, como gerar miniaturas, formato exato da API, e o desenho visual detalhado, desde que respeite as seções acima.
