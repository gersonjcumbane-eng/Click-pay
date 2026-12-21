# ClickPay — Dados gravados não persistem em produção (clickpay.co.mz)

## Sintoma (reproduzido em produção, conta mariah@clickpay.co.mz)
1. Salários & RH > Colaboradores & Folha > Adicionar Colaborador > Gravar → "Novo colaborador … adicionado com sucesso!", mas o "Diretório de Colaboradores" fica (0). Depois de recarregar a página também fica (0). Reproduzido 2 vezes.
2. Terceiros & Artigos > Novo Terceiro > Gravar → "Terceiro registado na ficha Primavera MPME!", mas o directório continua vazio, também depois de recarregar.

Impacto: os clientes perdem colaboradores, terceiros e, muito provavelmente, tudo o que o servidor guarda da mesma forma: contratos, facturas, compras, tesouraria, etc. Além disso, a app diz-lhes que a gravação correu bem.

## Causa provável (lida no código, commit 2f0ae26)
- `vercel.json` encaminha todo o `/api/*` para uma função serverless (`api/index.js` → `createApp` de `server.ts`).
- Os dados de negócio de cada empresa vivem **em memória** (`baseDadosClientes[...].employees`, `contratos`, terceiros via `withTenantFinancialContext`…). Só são persistidos por `saveRuntimeState()` (server.ts ~l.2329), que escreve `clickpay-runtime-state.json` em `/tmp` (l.1696).
- Na Vercel, cada instância tem a sua própria memória e o seu próprio `/tmp`, e ambos se perdem quando a instância é reciclada. O `POST /api/employees` (l.7577) grava numa instância. O `GET /api/employees` seguinte (feito por `loadData()` logo a seguir, em App.tsx ~l.931) pode cair noutra instância, ou numa instância nova, e devolve a lista vazia.
- `hydrateRegistryFromFirestoreRest` (l.13081) só recupera o registo de empresas e credenciais a partir do Firestore. Não recupera colaboradores, terceiros nem facturas.

## Segundo defeito: sucesso falso
- `EmployeeDirectory.tsx` ~l.579: chama `await onAdd(payload)` e mostra sempre `showSuccess(...)`. Mas `handleAddEmployee` em `App.tsx` ~l.921 apanha o erro internamente e não o propaga. Por isso o utilizador vê "sucesso" mesmo quando o servidor falha.
- `FinancialManagement.tsx` ~l.909: mostra sucesso antes de confirmar que o terceiro aparece de novo em `loadFinancialData()`.

## Correcção recomendada
1. **Persistência real (obrigatório).** Guardar os dados de cada empresa numa base duradoura e ler daí em cada pedido. Nunca guardar só em memória ou em `/tmp` num ambiente serverless.
   - Opção A, usando o que já existe: Firestore. Por exemplo `companies/{companyId}/employees/{id}`, `.../terceiros/{id}`, `.../vendas/{id}`, etc. Em cada `POST/PUT/DELETE`, escrever no Firestore (Admin SDK ou REST com token de serviço) e só responder 200 depois de a escrita ser confirmada. Em cada `GET`, ler do Firestore, ou hidratar a empresa do pedido antes de responder. Actualizar `firestore.rules` para estas sub-colecções, isolando-as por `empresa_id`.
   - Opção B: correr o `server.ts` como servidor de longa duração (já há `Dockerfile` e `ecosystem.config.cjs`), com um disco persistente, e apontar `/api` para ele. É mais rápido de pôr a funcionar, mas continua frágil se houver mais de uma réplica.
2. **Não mostrar sucesso falso.** Fazer `onAdd`/`onUpdate` devolverem `true/false` ou relançarem o erro, e só chamar `showSuccess` quando a resposta do servidor for OK e trouxer o registo criado. O mesmo em `handleSaveTerceiro` e nos restantes formulários.
3. **Verificar o isolamento entre empresas (risco, não testado).** O estado partilhado em memória (`founderActiveCompanyId`, `syncCompanyGlobalsIfActive`, `withTenantFinancialContext`) com pedidos concorrentes de empresas diferentes pode misturar dados entre elas. Ao migrar para o Firestore, cada pedido deve ler e escrever apenas no `companyId` da sessão.

## Como verificar a correcção
Os testes TestSprite já criados no projecto cobrem isto:
- "Novo colaborador fica gravado na folha salarial"
- "Falta injustificada desconta 1/30 do salário no recibo"
- "Novo cliente fica gravado no directório de terceiros"

Devem passar depois do deploy da correcção.
