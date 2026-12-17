# Ranking Everything — Documento de Produto

Oct 16, 2026 · @Nandes

App para criar salas de ranking colaborativo entre amigos (ex: notas de filmes depois de cada ida ao cinema), com ranking pessoal e ranking compartilhado por média.

---

## 1. Visão Geral

Ranking Everything é um PWA para grupos de amigos criarem salas de ranking colaborativo (ex: notas de filmes após cada ida ao cinema), com ranking pessoal e um ranking compartilhado por média.

- **Plataforma**: PWA instalável, build em Next.js, deploy na Vercel (plano Hobby, grátis para uso pessoal)
- **Backend**: Firebase — Firestore como banco de dados, Firebase Auth para login
- **Autenticação**: único método é login com Google; nome e foto de perfil vêm da conta Google e são salvos para usar como perfil do usuário no app
- **Imagens**: armazenadas como URL externa, sem upload de arquivo e sem Firebase Storage
- **Papéis**: Master (acesso global, é quem criou o app), Dono (criador de uma sala), Admin (promovido pelo dono), Membro (convidado pra sala)
- **Entrada em sala**: qualquer usuário autenticado entra automaticamente ao abrir o link ou digitar o código, sem aprovação prévia

## 2. Roadmap por Versão

### V1 — MVP

- Login com Google
- Criar sala (nome, categoria fixa como "Filmes", escolha da escala: 0–10 com decimais ou 0–5 estrelas com meio ponto)
- Entrar em sala via código/link, com entrada automática
- Papéis dono / admin / membro, dono promove e remove admins
- Dono ou admin adiciona itens (título, imagem por URL opcional, data do evento opcional)
- Votação na escala da sala, ou abstenção ("não participei" / "não quero votar")
- Voto sempre editável e visível para todos os membros da sala
- Ranking compartilhado por média, ignora abstenções, desempate por número de votos
- Ranking pessoal, ordenado pela nota de cada usuário
- Item aparece na lista desde a criação, mesmo com 0 votos
- Dono/admin pode editar ou excluir qualquer item, mesmo com votos existentes
- Membro pode sair da sala voluntariamente
- Dono pode remover qualquer membro, inclusive admins
- Master (o criador do app) acessa e modera qualquer sala
- Filtro de itens por nome e por data do evento, dentro da sala

### V2

- **Temporadas** (ciclos da sala, ex: um ano): encerrar a temporada atual limpa o feed e o ranking sem perder o histórico; fim opcional e automático por data. Detalhes na seção 7
- Agrupamento de itens por sessão/evento (ex: separar filmes por data da ida ao cinema, dentro da mesma sala)
- Notificações quando um novo item é adicionado ou quando todos já votaram
- Nome de exibição próprio por sala, diferente do nome do Google
- Estatísticas da sala (quem vota mais alto/baixo em média, quem mais participa)

### V3

- Comentários nos itens
- Temas/customização visual por sala
- Exportar ranking como imagem compartilhável ou PDF

## 3. Papéis e Permissões

| Ação | Master | Dono | Admin | Membro |
| --- | --- | --- | --- | --- |
| Criar uma nova sala (torna-se dono dela) | Sim | Sim | Sim | Sim |
| Editar configuração da sala (nome, escala de nota) | Sim | Sim | Não | Não |
| Excluir a sala | Sim | Sim | Não | Não |
| Iniciar, encerrar, reabrir ou editar o fim de uma temporada (V2) | Sim | Sim | Não | Não |
| Promover ou remover admins | Sim | Sim | Não | Não |
| Remover qualquer membro, inclusive admins | Sim | Sim | Não | Não |
| Adicionar item | Sim | Sim | Sim | Não |
| Editar ou excluir item, mesmo com votos | Sim | Sim | Sim | Não |
| Votar ou se abster | Sim\* | Sim | Sim | Sim |
| Ver o voto de todos os outros membros | Sim | Sim | Sim | Sim |
| Sair da sala voluntariamente | Não se aplica | Não (só pode excluir a sala, que é arquivada para todos) | Sim | Sim |

\*Master só vota se também estiver participando da sala como membro — o acesso irrestrito dele é pra suporte/moderação, não implica participação automática no ranking.

A partir da V2, adicionar itens, editá-los/excluí-los e votar só valem enquanto a temporada do item aceita escrita (ver seção 7); temporadas encerradas são somente leitura.

## 4. Modelo de Dados

Convenções: toda entidade tem `createdAt`/`updatedAt` (Firestore Timestamp); sala usa soft delete (campo `deletedAt`): dono só pode excluir a sala, nunca sair dela, e a exclusão arquiva/remove o acesso pra todos os membros; demais entidades seguem sem soft delete, exclusão definitiva; campos em camelCase; sala tem um `code` próprio (6 caracteres alfanuméricos, único) separado do ID do documento, usado no link de convite.

### users/{uid}

| Campo | Tipo | Descrição |
| --- | --- | --- |
| displayName | string | Nome vindo do Google |
| email | string | Email da conta Google |
| photoURL | string | Foto de perfil do Google |
| globalRole | "master" \| "user" | Define se tem acesso irrestrito global |
| createdAt | timestamp | — |

### rooms/{roomId}

| Campo | Tipo | Descrição |
| --- | --- | --- |
| name | string | Nome da sala, ex: "Clube do Cinema" |
| category | string | Categoria fixa definida na criação, ex: "Filmes" |
| ratingScale | "0-10" \| "0-5-stars" | Escala de nota escolhida ao criar a sala |
| code | string | Código único de 6 caracteres pra entrar via link |
| ownerId | string (uid) | Dono atual da sala |
| currentSeasonId | string (opcional, V2) | Temporada atual da sala; aponta pra `rooms/{roomId}/seasons/{seasonId}` |
| createdAt / updatedAt | timestamp | — |
| deletedAt | timestamp (opcional) | Soft delete: quando preenchido, a sala está excluída/arquivada pra todos os membros |

### rooms/{roomId}/members/{uid}

| Campo | Tipo | Descrição |
| --- | --- | --- |
| role | "owner" \| "admin" \| "member" | Papel do usuário dentro dessa sala |
| displayName | string | Cópia do nome, pra listar membros sem join |
| joinedAt | timestamp | — |

### rooms/{roomId}/seasons/{seasonId} (V2)

| Campo | Tipo | Descrição |
| --- | --- | --- |
| name | string | Nome da temporada, ex: "2026" ou "Especial Oscar" |
| startedAt | timestamp | Quando a temporada foi criada (servidor, UTC) |
| endsAt | timestamp ou null | Fim automático cadastrado pelo dono, em UTC; é um limite exclusivo (ver seção 7). Null = sem fim, só encerra manualmente |
| endedAt | timestamp ou null | Preenchido quando o dono encerra manualmente |
| voteGraceDays | number | Dias extras, depois do fim, em que ainda dá pra votar (0, 3, 7 ou 14; padrão 7) |
| ratingScale | "0-10" \| "0-5-stars" | Cópia da escala da sala na criação da temporada, pro histórico não mudar se a escala da sala mudar depois |
| createdAt / updatedAt | timestamp | — |

### rooms/{roomId}/items/{itemId}

| Campo | Tipo | Descrição |
| --- | --- | --- |
| seasonId | string (V2) | Temporada em que o item foi adicionado; gravado na criação e nunca muda |
| title | string | Nome do item, ex: nome do filme |
| imageUrl | string (opcional) | URL externa da imagem |
| eventDate | date (opcional) | Data do evento, ex: data da ida ao cinema |
| addedBy | string (uid) | Quem adicionou o item |
| createdAt / updatedAt | timestamp | — |

### rooms/{roomId}/items/{itemId}/votes/{uid}

| Campo | Tipo | Descrição |
| --- | --- | --- |
| status | "voted" \| "abstained_no_participation" \| "abstained_no_vote" | Votou, não participou do evento, ou não quis votar |
| score | number ou null | Nota na escala da sala; null se abstido |
| votedAt / updatedAt | timestamp | — |

O ranking compartilhado considera apenas votos com status "voted", ignorando abstenções; o desempate é feito pelo número de votos recebidos.

## 5. Navegação

Fluxo principal entre as telas do app (6 telas):

```
Login → Minhas Salas → Criar Sala → Sala (principal) → Item / Votação
                     ↘ Entrar com código ↗        ↘ Membros da Sala
```

## 6. Telas — Descrição Detalhada

### 6.1 Login

Tela única com botão "Entrar com Google". Sem outro método de autenticação.

### 6.2 Minhas Salas

Lista as salas que o usuário participa, como dono, admin ou membro. Botões para "Criar sala" e "Entrar com código".

### 6.3 Criar Sala

Formulário com nome da sala, categoria (texto livre, ex: "Filmes") e escolha da escala de nota (0–10 ou 0–5 estrelas). Ao salvar, o usuário se torna dono e é redirecionado pra sala criada.

### 6.4 Sala (principal)

Mostra o ranking compartilhado (média) e alterna pra "Meu ranking" (ordenado pela nota do próprio usuário). Lista os itens com imagem, nota média e status de votação, com filtro por nome do item e por data do evento. Botão "Adicionar item" visível só pra dono/admin. Acesso à lista de membros e ao código/link de convite.

Na V2: a tela mostra só a temporada atual, com um seletor de temporadas ("2026 ▾ / 2025 / 2024") pra ver o histórico em somente leitura, um chip com o prazo ("Termina em 12 dias") e os avisos de encerramento descritos na seção 7.

### 6.5 Item / Votação

Detalhe de um item: imagem, título, campo pra votar na escala da sala, opções "não participei" / "não quero votar", e lista dos votos de todos os membros, sempre visível. Dono/admin tem botões de editar e excluir o item.

### 6.6 Membros da Sala

Lista de todos os membros com seu papel. Dono pode promover/demover admin e remover qualquer membro. Membro comum pode sair da sala por aqui.

## 7. Temporadas (V2)

Uma temporada é um ciclo da sala (ex: um ano de filmes). Encerrar a temporada limpa o feed e o ranking da sala sem perder nada: os itens e votos antigos continuam acessíveis em modo somente leitura. Membros, papéis, código de convite e categoria não mudam entre temporadas.

### 7.1 Conceitos

- A sala sempre aponta pra uma temporada atual (`currentSeasonId`). Itens novos entram nela, e o feed, o ranking compartilhado e o "Meu ranking" mostram só ela.
- Encerrar não move nem copia itens e votos: só muda o estado da temporada. Por isso é barato e não precisa de escrita em lote.
- O **estado é derivado da data**, nunca gravado por um processo agendado (o projeto não tem Cloud Functions). Quando a data de fim passa, a temporada vale como encerrada pra todo mundo, sem que ninguém precise escrever nada, então não há condição de corrida entre clientes.

### 7.2 Estados da temporada

| Estado | Quando | Adicionar/editar item | Votar |
| --- | --- | --- | --- |
| Ativa | Antes de `endsAt` (ou sem `endsAt`) e sem `endedAt` | Sim | Sim |
| Votação final | Depois de `endsAt`, dentro da carência `voteGraceDays` | Não | Sim |
| Encerrada | Depois da carência, ou com `endedAt` preenchido | Não | Não |

- Encerramento manual (`endedAt`) é imediato e ignora a carência.
- Itens novos nunca entram numa temporada fora do estado "Ativa". Um filme assistido no fim do ano mas adicionado depois entra na temporada seguinte; o `eventDate` não decide a temporada, só o momento em que o item foi adicionado.

### 7.3 Criar uma temporada

Só o dono (e o Master) cria uma temporada. Ao criar, o dono escolhe um dos modelos de fim:

- **Ano civil**: o dono informa só o ano (ex: `2026`). O nome da temporada é o próprio ano, e o sistema entende o período de 1/1 a 31/12 daquele ano.
- **Data personalizada**: nome livre (ex: "Especial Oscar") e uma data de fim.
- **Sem fim**: só encerra quando o dono encerrar manualmente.

Também escolhe a carência de votação (0, 3, 7 ou 14 dias; padrão 7). A escala de nota da sala é copiada pra temporada nesse momento.

### 7.4 Quando a temporada termina

- **Sem iniciar a próxima automaticamente.** A próxima só começa quando o dono iniciar. Enquanto isso, a sala mostra "Temporada encerrada" pra todos, com o histórico visível.
- Se quem estiver vendo for o dono (ou o Master), aparece também o botão **"Iniciar nova temporada"**, com os dados já preenchidos (se a anterior era ano civil, sugere o ano seguinte).
- Admins e membros veem só o aviso "Temporada encerrada", sem o botão.
- Encerramento manual ("Encerrar agora", com confirmação): a temporada fica encerrada na hora e o botão "Iniciar nova temporada" aparece em seguida, como no encerramento por data.

### 7.5 Editar o fim e reabrir

- Com a temporada ativa, o dono pode estender, encurtar ou remover o fim. Não pode definir um fim no passado (pra isso existe o encerramento manual).
- Depois que o fim passou e **ainda não existe temporada seguinte**, estender o fim funciona como reabrir. Também dá pra desfazer um encerramento manual nessa mesma condição.
- Depois que a próxima temporada foi iniciada, a anterior não pode mais ser reaberta.

### 7.6 Fuso horário

- Os timestamps ficam no banco em UTC (padrão do Firestore) e a interface sempre exibe no horário de Brasília (`America/Sao_Paulo`, UTC-3, sem horário de verão).
- O fim é guardado como **limite exclusivo**: a temporada aceita escrita enquanto `request.time < endsAt`. Pro ano civil de 2026, `endsAt` é 1/1/2027 00:00 em Brasília, ou seja, `2027-01-01T03:00:00Z`; na tela aparece como "fim em 31/12/2026". A carência soma `voteGraceDays` dias a esse limite.

### 7.7 Avisos dentro do app

Sem notificações push (continuam na V2 geral), o aviso fica na interface:

- Chip na sala e no card de "Minhas Salas": "Temporada 2026 · termina em 12 dias".
- Nos últimos 7 dias, banner pro dono: "Falta pouco. Quer estender ou já preparar a próxima?".
- Em "Votação final": aviso pra todos ("Votação final: encerra em 5 dias").
- A tela agenda um `setTimeout` pro instante do fim, então a sala muda de estado sozinha com a página aberta.

### 7.8 Histórico

- Seletor de temporada na sala. Temporadas encerradas mostram ranking compartilhado, "Meu ranking" e votos de todos, só leitura, com o aviso "Temporada encerrada" nas telas de item (sem estrelas, editar ou excluir).
- Temporadas encerradas são lidas com leitura pontual (`getDocs`), sem listeners em tempo real.

## 8. Pontos de Atenção Técnica

- **PWA**: precisa de `manifest.json` e service worker configurados; a Vercel já serve com HTTPS automático, requisito pra instalação e funcionamento do service worker
- **Tempo real**: o `onSnapshot` do Firestore entrega atualização em tempo real de votos e ranking, sem precisar de WebSocket próprio — resolve a limitação de funções serverless da Vercel pra multiplayer leve como esse
- **Regras de segurança** (`firestore.rules`): crítico validar o papel (dono/admin/membro) nas regras do Firestore antes de permitir escrita, não dá pra confiar só na checagem feita na UI
- **Geração do código de convite**: ao criar a sala, gerar um código de 6 caracteres e checar se já existe antes de salvar, pra evitar colisão
- **Cálculo da média**: por enquanto fica client-side, recalculada a cada leitura a partir dos votos — mais simples de implementar. Migrar pra uma Cloud Function com campo `averageScore` cacheado no item fica como otimização futura, se a sala crescer muito (a cota gratuita do plano Blaze já cobriria isso: 2 milhões de invocações e 400.000 GB-segundos de computação por mês)
- **Imagens via URL**: sem validação de que o link aponta pra uma imagem válida; um link quebrado ou alterado depois mostra um placeholder genérico no lugar da imagem
- **Filtro por nome e data**: filtro por data do evento pode ser feito via query direta no campo `eventDate`; filtro por nome provavelmente precisa ser client-side, já que o Firestore não busca por substring nativamente — considerar Algolia/Typesense só se a lista de itens crescer muito
- **Papel de Master**: sem interface de administração no V1 — Nandes vai se cadastrar normalmente no app e setar `globalRole: "master"` manualmente direto no Firestore
- **Temporadas e regras do Firestore (V2)**: escrever item ou voto passa a exigir que a temporada do item aceite escrita, comparando `request.time` com `endsAt`/`endedAt`/`voteGraceDays` (relógio do servidor, não adulterável). Criar temporada é só dono/Master. As regras de item/voto precisam de leituras extras (`get` do item e da temporada), dentro do limite de leituras por requisição
- **Temporadas: salas antigas (legacy)**: itens já existentes não têm `seasonId` e o Firestore não filtra por campo ausente. Em vez de um script de migração, uma sala sem `currentSeasonId` continua funcionando como antes (todos os itens, sem restrição) e o dono vê o botão "Ativar temporadas": ele cria a primeira temporada e o app grava o `seasonId` nos itens existentes (em lote) antes de apontar a sala pra ela. Salas novas já nascem com a primeira temporada
- **Temporadas: código afetado**: `addItem` grava `seasonId`; `useItems`, `useAllItemVotes` e `useRoomCounts` (contagem em "Minhas Salas") passam a filtrar pela temporada atual; um helper único (`getSeasonStatus`) calcula o estado da temporada no cliente

## 9. Itens em Aberto

- Formato exato do agrupamento por sessão/evento na V2: tag livre (`eventDate`) ou uma entidade própria "Sessão" com seus próprios itens. Direção atual: Temporada é a entidade de agrupamento anual (seção 7) e `eventDate` continua como tag livre de sessão, sem juntar os dois
- Temporadas: a versão (V2) é uma suposição, ainda não confirmada em relação ao fim do V1
- Temporadas: ranking de todos os tempos (juntando temporadas), botão "Reassistir" (copiar item pra temporada nova) e retrospectiva com pódio no encerramento ficaram como extras, sem decisão
