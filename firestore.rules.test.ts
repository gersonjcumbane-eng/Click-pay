import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  hashPassword,
  verifyPassword,
  isHashedPassword,
  scanFileForMalware,
  inspectPayloadForThreats,
  sanitizeObjectDeep
} from './src/lib/security';

async function runSecurityTests() {
  console.log('Running ClickPay Cyber-Defense & Antivirus Verification Suite...');

  // 1. Password hashing & verification tests
  const pw = 'EmpresaSegura2026!';
  const hashed = await hashPassword(pw);
  assert.equal(isHashedPassword(hashed), true, 'Password must use cpk_v1 salted hash prefix');
  assert.notEqual(hashed.includes(pw), true, 'Hash must not contain plaintext password');
  assert.equal(await verifyPassword(pw, hashed), true, 'Valid password must verify against hash');
  assert.equal(await verifyPassword('SenhaErrada!', hashed), false, 'Wrong password must be rejected');

  // 2. Antivirus tests — Malware & Exploits MUST be blocked
  const peExeBase64 = Buffer.from('MZ\x90\x00\x03\x00\x00\x00This program cannot be run in DOS mode').toString('base64');
  const peScan = await scanFileForMalware({ base64: peExeBase64, mimeType: 'application/pdf', fileName: 'folha.pdf.exe' });
  assert.equal(peScan.safe, false, 'Executable PE/double-extension must be blocked');

  const pdfJsBase64 = Buffer.from('%PDF-1.7\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\n%%EOF').toString('base64');
  const pdfJsScan = await scanFileForMalware({ base64: pdfJsBase64, mimeType: 'application/pdf', fileName: 'contrato.pdf' });
  assert.equal(pdfJsScan.safe, false, 'PDF with embedded JavaScript exploit must be blocked');

  const eicarStr = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
  const eicarScan = await scanFileForMalware({
    base64: Buffer.from(eicarStr).toString('base64'),
    mimeType: 'text/csv',
    fileName: 'colaboradores.csv'
  });
  assert.equal(eicarScan.safe, false, 'EICAR signature must be blocked');

  const svgXssBase64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.cookie)</script></svg>').toString('base64');
  const svgScan = await scanFileForMalware({ base64: svgXssBase64, mimeType: 'image/svg+xml', fileName: 'logo.svg' });
  assert.equal(svgScan.safe, false, 'Malicious SVG with XSS script must be blocked');

  // 3. Antivirus tests — Clean legitimate files MUST pass
  const cleanPdfBase64 = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF').toString('base64');
  const cleanPdfScan = await scanFileForMalware({ base64: cleanPdfBase64, mimeType: 'application/pdf', fileName: 'folha_salarios.pdf' });
  assert.equal(cleanPdfScan.safe, true, 'Clean PDF must pass antivirus scan');

  const cleanPngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');
  const cleanPngScan = await scanFileForMalware({ base64: cleanPngBase64, mimeType: 'image/png', fileName: 'logo.png' });
  assert.equal(cleanPngScan.safe, true, 'Clean PNG must pass antivirus scan');

  // 4. WAF & Prototype Pollution tests
  const xssPayload = { nome: '<script>fetch("https://evil.test")</script>' };
  assert.equal(inspectPayloadForThreats(xssPayload).safe, false, 'XSS payload must be blocked');

  const sqliPayload = { q: "admin' OR '1'='1' UNION SELECT * FROM users" };
  assert.equal(inspectPayloadForThreats(sqliPayload).safe, false, 'SQLi payload must be blocked');

  const nosqliPayload = { email: { $ne: null } };
  assert.equal(inspectPayloadForThreats(nosqliPayload).safe, false, 'NoSQLi $ne operator must be blocked');

  const protoInput = JSON.parse('{"__proto__":{"polluted":true},"nome":"Empresa"}');
  const sanitized = sanitizeObjectDeep(protoInput);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized, '__proto__'), false, '__proto__ must be stripped');

  // 5. Static Audit of firestore.rules (no wildcard allow read, write: if true)
  const rulesText = fs.readFileSync('firestore.rules', 'utf8');
  assert.equal(/allow\s+read\s*,\s*write\s*:\s*if\s+true\s*;/.test(rulesText), false, 'firestore.rules must never allow read, write: if true');
  assert.equal(/isValidId\(/.test(rulesText), true, 'firestore.rules must enforce isValidId');
  assert.equal(/isValidSupportTicket\(/.test(rulesText), true, 'firestore.rules must enforce isValidSupportTicket');
  assert.equal(/data\.logo\s+is\s+string\s*&&\s*data\.logo\.size\(\)\s*<=\s*150000/.test(rulesText), true, 'firestore.rules must validate per-company logo string size <= 150000');
  assert.equal(/match\s+\/erp_backups\/\{backupId\}[\s\S]*?allow\s+create,\s*update:\s*if\s+isValidId\(backupId\)\s*&&\s*isSuperAdmin\(\)/.test(rulesText), true, 'erp_backups writes must require isSuperAdmin()');
  assert.equal(/match\s+\/backups\/\{backupId\}[\s\S]*?allow\s+create,\s*update:\s*if\s+isValidId\(backupId\)\s*&&\s*isSuperAdmin\(\)/.test(rulesText), true, 'backups writes must require isSuperAdmin()');
  assert.equal(rulesText.includes('admin@clickpay.co.mz'), false, 'firestore.rules must not include admin@clickpay.co.mz');
  assert.equal(rulesText.includes('admin@payrolltech.co.mz'), false, 'firestore.rules must not include admin@payrolltech.co.mz');
  assert.equal(/isValidTenantEnvelope\(/.test(rulesText), true, 'firestore.rules must enforce isValidTenantEnvelope');
  assert.equal(/canAccessCompanyData\(/.test(rulesText), true, 'firestore.rules must enforce canAccessCompanyData');
  const requiredSubcollections = [
    'employees', 'contratos', 'terceiros', 'artigos', 'vendas', 'compras',
    'caixa', 'payment_logs', 'vales', 'crm_records', 'accounting_records',
    'treasury_records', 'settings'
  ];
  for (const sub of requiredSubcollections) {
    assert.equal(new RegExp(`match\\s+\\/${sub}\\/\\{recordId\\}`).test(rulesText), true, `firestore.rules must declare subcollection /${sub}/{recordId}`);
  }

  // 6. Static regression checks against Firestore Enterprise listDocuments 403 bug
  assert.equal(/function\s+isVerifiedFounder\(\)[\s\S]*?email_verified\s*==\s*true/.test(rulesText), true, 'firestore.rules isVerifiedFounder() must require email_verified == true');
  assert.equal(/function\s+canAccessCompanyData\(companyId\)\s*\{\s*return\s+isVerifiedFounder\(\)/.test(rulesText), true, 'firestore.rules canAccessCompanyData() must short-circuit isVerifiedFounder() first');

  const tenantPersistenceSrc = fs.readFileSync('src/services/firestoreTenantPersistence.ts', 'utf8');
  assert.equal(tenantPersistenceSrc.includes(':runQuery'), true, 'firestoreTenantPersistence.ts must use :runQuery instead of listDocuments');
  assert.equal(/\?pageSize=\d+/.test(tenantPersistenceSrc), false, 'firestoreTenantPersistence.ts must not use REST ?pageSize= listDocuments calls');

  const serverSrc = fs.readFileSync('server.ts', 'utf8');
  assert.equal(/\?pageSize=\d+/.test(serverSrc), false, 'server.ts must not use REST ?pageSize= listDocuments calls');
  assert.equal(serverSrc.includes('deletedCompanyIds'), true, 'server.ts must persist deletedCompanyIds tombstones');
  assert.equal(serverSrc.includes('deleteCompanyFromFirestoreRest('), true, 'server.ts must delete companies from Firestore REST');
  assert.equal(serverSrc.includes('deleteSqlCompany('), true, 'server.ts must delete companies from Cloud SQL');
  assert.equal(tenantPersistenceSrc.includes('export async function deleteCompanyFromFirestoreRest'), true, 'firestoreTenantPersistence.ts must export deleteCompanyFromFirestoreRest');

  // 7. Static regression checks for new-user onboarding/activation 401/403 prevention
  assert.equal(tenantPersistenceSrc.includes('export async function ensureTenantFirestoreOwnershipRest'), true, 'firestoreTenantPersistence.ts must export ensureTenantFirestoreOwnershipRest');
  assert.equal(tenantPersistenceSrc.includes('currentDocument.exists=false'), true, 'ensureTenantFirestoreOwnershipRest must use currentDocument.exists=false precondition');
  assert.equal(tenantPersistenceSrc.includes('isVerifiedFounderBearer'), true, 'commitTenantFirestoreChanges must restrict protected company fields for non-founder callers');
  assert.equal(serverSrc.includes('ensureTenantProvisionedForSessionUser('), true, 'server.ts must call ensureTenantProvisionedForSessionUser');
  assert.equal(serverSrc.includes('empresaId: companyId'), true, 'register-onboarding must return canonical empresaId');
  assert.equal(serverSrc.includes('firebaseSessionReady: Boolean(capturedFirebaseIdToken)'), true, 'activate-code must report firebaseSessionReady and return firebaseIdToken');
  assert.equal(/match\s+\/companies\/\{companyId\}[\s\S]*?incoming\(\)\.email\.lower\(\)\s*==\s*request\.auth\.token\.email\.lower\(\)/.test(rulesText), true, 'firestore.rules /companies create must block signed-in users from spoofing another email');
  const onboardingSrc = fs.readFileSync('src/components/OnboardingWizard.tsx', 'utf8');
  assert.equal(onboardingSrc.includes('data.empresaId'), true, 'OnboardingWizard must sync Firestore using canonical server empresaId');
  assert.equal(onboardingSrc.includes('setMemoryFirebaseToken(data.firebaseIdToken)'), true, 'OnboardingWizard must store firebaseIdToken on activate-code');
  const dbTaxSrc = fs.readFileSync('src/db_tax.ts', 'utf8');
  assert.equal(dbTaxSrc.includes('return [...comprasStore];'), true, 'getCompras must return a shallow copy');
  assert.equal(dbTaxSrc.includes('return [...vendasStore];'), true, 'getVendas must return a shallow copy');
  assert.equal(serverSrc.includes('return result === undefined ? result : cloneJson(result);'), true, 'withTenantFinancialContextAsync must clone return value before restoring globals');

  // 8. Fase 1 — Vendas & Facturação Profissional
  const { REAL_MONEY_MOVEMENT_ENABLED, PAYMENTS_MODULE_LOCKED } = await import('./src/lib/authSession');
  assert.equal(REAL_MONEY_MOVEMENT_ENABLED, false, 'REAL_MONEY_MOVEMENT_ENABLED must be false in Facturação Profissional mode');
  assert.equal(PAYMENTS_MODULE_LOCKED, false, 'PAYMENTS_MODULE_LOCKED must be false so manual invoice payments work');

  const {
    addArtigo,
    addVenda,
    liquidarVenda,
    anularVenda,
    converterDocumentoVenda,
    deleteVenda,
    getResumoContasCorrentes,
    getContaCorrenteMovimentos,
    isVendaFiscal,
    normalizarLinhasVenda,
    getArtigos
  } = await import('./src/db_tax');

  // Verify non-fiscal document classification
  assert.equal(isVendaFiscal({ tipo_documento: 'PF', estado: 'Pendente' } as any), false, 'PF must be non-fiscal');
  assert.equal(isVendaFiscal({ tipo_documento: 'GR', estado: 'Pendente' } as any), false, 'GR must be non-fiscal');
  assert.equal(isVendaFiscal({ tipo_documento: 'GT', estado: 'Pendente' } as any), false, 'GT must be non-fiscal');
  assert.equal(isVendaFiscal({ tipo_documento: 'RC', estado: 'Cobrado' } as any), false, 'RC must be non-fiscal');
  assert.equal(isVendaFiscal({ tipo_documento: 'FT', estado: 'Parcial' } as any), true, 'FT Parcial must be fiscal');
  assert.equal(isVendaFiscal({ tipo_documento: 'ND', estado: 'Pendente' } as any), true, 'ND must be fiscal');
  assert.equal(isVendaFiscal({ tipo_documento: 'FT', estado: 'Anulado' } as any), false, 'Anulado must be excluded from fiscal totals');

  // Multi-line normalization with discount & mixed VAT rates
  const norm = normalizarLinhasVenda([
    { descricao: 'Serviço Geral', quantidade: 2, preco_unitario: 1000, desconto_percentual: 10, taxa_iva: 16 },
    { descricao: 'Artigo Saúde', quantidade: 1, preco_unitario: 500, desconto_percentual: 0, taxa_iva: 5 },
    { descricao: 'Isento', quantidade: 1, preco_unitario: 200, desconto_percentual: 0, taxa_iva: 0 }
  ]);
  assert.equal(norm.valor_base, 2500, 'Net subtotal must sum discounted lines (1800 + 500 + 200 = 2500)');
  assert.equal(norm.valor_desconto, 200, 'Discount total must be 200');
  assert.equal(norm.valor_iva, 313, 'Mixed VAT must be 288 + 25 + 0 = 313');
  assert.equal(norm.total_com_iva, 2813, 'Total must be 2500 + 313 = 2813');

  // Stock control: GR deducts stock once, GR -> FT conversion MUST NOT double-deduct
  const testArt = addArtigo({
    codigo: 'TST-FASE1-01',
    nome: 'Cimento Teste Fase 1',
    tipo: 'Produto',
    unidade: 'Cx',
    preco_compra: 400,
    preco_venda: 500,
    stock_atual: 20,
    stock_minimo: 5,
    taxa_iva: 16
  });
  const grLinhas = normalizarLinhasVenda([
    { artigo_id: testArt.id, descricao: testArt.nome, quantidade: 5, preco_unitario: 500, taxa_iva: 16 }
  ]);
  const grDoc = addVenda({
    tipo_documento: 'GR',
    numero_factura: 'GR 2026/901',
    cliente: 'Cliente Teste Fase 1',
    nuit_cliente: '400999888',
    periodo: 'Dezembro 2026',
    data: '2026-12-01',
    categoria: 'Produtos',
    local_carga: 'Maputo',
    local_descarga: 'Matola',
    linhas: grLinhas.linhas,
    valor_base: grLinhas.valor_base,
    taxa_iva: grLinhas.taxa_iva_efetiva,
    valor_iva: grLinhas.valor_iva,
    total_com_iva: grLinhas.total_com_iva,
    estado: 'Pendente',
    metodo_recebimento: 'Transferencia_Bancaria',
    descricao: testArt.nome
  });
  assert.equal(getArtigos().find(a => a.id === testArt.id)?.stock_atual, 15, 'GR must deduct 5 units from stock');

  const ftFromGr = converterDocumentoVenda(grDoc.id, 'FT', { periodo: 'Dezembro 2026', data: '2026-12-02' });
  assert.ok(ftFromGr, 'Converted FT must not be null');
  assert.equal(ftFromGr.tipo_documento, 'FT', 'Converted doc must be FT');
  assert.equal(ftFromGr.doc_origem_id, grDoc.id, 'Converted FT must link doc_origem_id to GR');
  assert.equal(getArtigos().find(a => a.id === testArt.id)?.stock_atual, 15, 'Converting GR -> FT must NOT double-deduct stock');
  assert.equal(Boolean(ftFromGr.hash_controlo && ftFromGr.imutavel), true, 'Emitted FT must carry hash_controlo and imutavel=true');

  // Immutability check: deleteVenda must block emitted FT
  assert.throws(() => deleteVenda(ftFromGr.id), /Imutabilidade Fiscal|Anular/i, 'deleteVenda must block emitted fiscal FT');

  // Partial then mixed settlement on FT (emits sequential RC numbers)
  const ftTotal = ftFromGr.total_com_iva;
  const liq1 = liquidarVenda(ftFromGr.id, 'M-Pesa', '2026-12-05', {
    pagamentos: [{ valor: 1000, metodo: 'M-Pesa', referencia: 'MP-001', data: '2026-12-05' }]
  });
  assert.ok(liq1, 'First settlement must succeed');
  assert.equal(liq1.venda.estado, 'Parcial', 'Partial payment must set estado to Parcial');
  assert.equal(liq1.venda.valor_pago, 1000, 'valor_pago must equal 1000');
  assert.equal(Number((liq1.venda.saldo_pendente || 0).toFixed(2)), Number((ftTotal - 1000).toFixed(2)), 'saldo_pendente must match remainder');
  assert.match(liq1.reciboNumero, /^RC \d{4}\/\d+$/, 'First settlement must emit sequential RC');

  const rest = Number((ftTotal - 1000).toFixed(2));
  const half = Number((rest / 2).toFixed(2));
  const rem = Number((rest - half).toFixed(2));
  const liq2 = liquidarVenda(ftFromGr.id, 'TPA', '2026-12-06', {
    pagamentos: [
      { valor: half, metodo: 'TPA', referencia: 'TPA-1', data: '2026-12-06' },
      { valor: rem, metodo: 'Transferencia_Bancaria', referencia: 'TB-2', data: '2026-12-06' }
    ]
  });
  assert.ok(liq2, 'Second settlement must succeed');
  assert.equal(liq2.venda.estado, 'Cobrado', 'Full settlement must set estado to Cobrado');
  assert.equal(Number((liq2.venda.saldo_pendente || 0).toFixed(2)), 0, 'saldo_pendente must be 0 after full payment');
  assert.notEqual(liq2.reciboNumero, liq1.reciboNumero, 'Second settlement must emit a distinct RC number');

  // Customer current account aging ledger
  const resumoCC = getResumoContasCorrentes();
  assert.equal(Array.isArray(resumoCC), true, 'getResumoContasCorrentes must return array');
  const clienteResumo = resumoCC.find(r => r.nuit === '400999888');
  assert.ok(clienteResumo, 'Current account summary must include test customer');
  const movsCC = getContaCorrenteMovimentos(clienteResumo.chave);
  assert.equal(movsCC.movimentos.length >= 2, true, 'Current account ledger must contain FT debit and RC credits');

  // Cancellation reverses stock on direct product FT
  const cancelLinhas = normalizarLinhasVenda([
    { artigo_id: testArt.id, descricao: testArt.nome, quantidade: 3, preco_unitario: 500, taxa_iva: 16 }
  ]);
  const ftCancel = addVenda({
    tipo_documento: 'FT',
    numero_factura: 'FT 2026/902',
    cliente: 'Cliente Anulacao',
    nuit_cliente: '400777666',
    periodo: 'Dezembro 2026',
    data: '2026-12-10',
    categoria: 'Produtos',
    linhas: cancelLinhas.linhas,
    valor_base: cancelLinhas.valor_base,
    taxa_iva: cancelLinhas.taxa_iva_efetiva,
    valor_iva: cancelLinhas.valor_iva,
    total_com_iva: cancelLinhas.total_com_iva,
    estado: 'Pendente',
    metodo_recebimento: 'Transferencia_Bancaria',
    descricao: testArt.nome
  });
  assert.equal(getArtigos().find(a => a.id === testArt.id)?.stock_atual, 12, 'Direct FT must deduct 3 units');
  const anulado = anularVenda(ftCancel.id, 'Erro de emissão no documento de teste');
  assert.ok(anulado, 'anularVenda must return updated document');
  assert.equal(anulado.estado, 'Anulado', 'anularVenda must mark document Anulado');
  assert.equal(getArtigos().find(a => a.id === testArt.id)?.stock_atual, 15, 'anularVenda must restore deducted stock');

  // Server routes presence checks (Fase 1)
  assert.equal(serverSrc.includes("'/api/vendas/conta-corrente'"), true, 'server.ts must expose /api/vendas/conta-corrente');
  assert.equal(serverSrc.includes("'/api/vendas/verificar/:numero'"), true, 'server.ts must expose /api/vendas/verificar/:numero');
  assert.equal(serverSrc.includes("'/api/vendas/:id/anular'"), true, 'server.ts must expose /api/vendas/:id/anular');
  assert.equal(serverSrc.includes("'/api/vendas/:id/converter'"), true, 'server.ts must expose /api/vendas/:id/converter');

  // 9. Fase 2 — Multi-Armazém, Movimentos de Stock & Sessões POS Rápido
  const {
    ensureArmazemPadrao,
    addArmazem,
    deleteArmazem,
    registarMovimentoStock,
    getStockNoArmazem,
    getMovimentosStock,
    abrirSessaoPos,
    getSessaoPosAtiva,
    fecharSessaoPos
  } = await import('./src/db_tax');

  const padrao = ensureArmazemPadrao();
  assert.equal(padrao.padrao, true, 'Default warehouse must exist');
  const lojaMatola = addArmazem({ codigo: 'ARM-02', nome: 'Loja Matola Teste', localizacao: 'Matola' });
  assert.throws(() => deleteArmazem(padrao.id), /padrão/i, 'Default warehouse must not be deletable');

  // Ensure testArt has 15 in default warehouse
  assert.equal(getStockNoArmazem(getArtigos().find(a => a.id === testArt.id)!, padrao.id), 15, 'Default warehouse must hold 15 units');

  // Transfer 6 units to Loja Matola
  const movTr = registarMovimentoStock({
    tipo: 'Transferencia',
    artigo_id: testArt.id,
    quantidade: 6,
    armazem_origem_id: padrao.id,
    armazem_destino_id: lojaMatola.id,
    motivo: 'Abastecimento loja teste'
  });
  assert.equal(movTr.tipo, 'Transferencia', 'Movement must be Transferencia');
  const artAfterTr = getArtigos().find(a => a.id === testArt.id)!;
  assert.equal(getStockNoArmazem(artAfterTr, padrao.id), 9, 'Origin warehouse must drop from 15 to 9');
  assert.equal(getStockNoArmazem(artAfterTr, lojaMatola.id), 6, 'Destination warehouse must rise from 0 to 6');
  assert.equal(artAfterTr.stock_atual, 15, 'Total article stock must remain 15 after transfer');

  // Guard: transferring more than available must throw
  assert.throws(
    () =>
      registarMovimentoStock({
        tipo: 'Transferencia',
        artigo_id: testArt.id,
        quantidade: 99,
        armazem_origem_id: lojaMatola.id,
        armazem_destino_id: padrao.id,
        motivo: 'Excesso inválido'
      }),
    /insuficiente/i,
    'Transferring more than available stock must throw'
  );

  // Guard: cannot delete warehouse that still holds stock
  assert.throws(() => deleteArmazem(lojaMatola.id), /stock existente/i, 'Warehouse with stock must not be deletable');

  // POS Session open -> FR sale from Loja Matola -> live totals -> close Z
  const sessao = abrirSessaoPos({ armazem_id: lojaMatola.id, operador: 'Caixa Teste', fundo_maneio: 1000 });
  assert.equal(sessao.estado, 'Aberta', 'POS session must open as Aberta');
  assert.match(sessao.numero_sessao, /^POS \d{4}\/\d+$/, 'POS session must use sequential number');

  const posLinhas = normalizarLinhasVenda([
    { artigo_id: testArt.id, descricao: testArt.nome, quantidade: 2, preco_unitario: 500, taxa_iva: 16 }
  ]);
  const posVenda = addVenda({
    tipo_documento: 'FR',
    numero_factura: 'FR 2026/950',
    cliente: 'Consumidor Final',
    nuit_cliente: '',
    periodo: 'Dezembro 2026',
    data: '2026-12-26',
    categoria: 'Produtos',
    linhas: posLinhas.linhas,
    valor_base: posLinhas.valor_base,
    taxa_iva: posLinhas.taxa_iva_efetiva,
    valor_iva: posLinhas.valor_iva,
    total_com_iva: posLinhas.total_com_iva,
    estado: 'Cobrado',
    metodo_recebimento: 'Caixa',
    descricao: testArt.nome,
    armazem_id: lojaMatola.id,
    pos_sessao_id: sessao.id,
    valor_entregue: 1500,
    troco: Number((1500 - posLinhas.total_com_iva).toFixed(2))
  });
  assert.equal(getStockNoArmazem(getArtigos().find(a => a.id === testArt.id)!, lojaMatola.id), 4, 'POS sale must deduct 2 units from Loja Matola');

  const ativa = getSessaoPosAtiva(lojaMatola.id);
  assert.ok(ativa, 'Active POS session must be found');
  assert.equal(ativa.qtd_documentos, 1, 'Session must count 1 sale');
  assert.equal(ativa.total_vendas, posVenda.total_com_iva, 'Session total must match POS sale');
  const esperado = Number((1000 + posVenda.total_com_iva).toFixed(2));
  assert.equal(ativa.valor_esperado_caixa, esperado, 'Expected cash must equal fundo_maneio + Caixa sales');

  const fechada = fecharSessaoPos(sessao.id, { valor_contado: esperado - 10, observacoes: 'Quebra teste' });
  assert.ok(fechada, 'Closed session must be returned');
  assert.equal(fechada.estado, 'Fechada', 'Session must be marked Fechada');
  assert.equal(fechada.diferenca_caixa, -10, 'Cash variance must equal contado - esperado (-10)');
  assert.equal(getMovimentosStock({ artigo_id: testArt.id }).length >= 2, true, 'Stock movement history must record transfers and sales');

  // Fase 2 Server route presence checks & settings/company_ext reuse (zero rules drift)
  assert.equal(serverSrc.includes("'/api/armazens'"), true, 'server.ts must expose /api/armazens');
  assert.equal(serverSrc.includes("'/api/stock/movimento'"), true, 'server.ts must expose /api/stock/movimento');
  assert.equal(serverSrc.includes("'/api/pos/sessoes/abrir'"), true, 'server.ts must expose /api/pos/sessoes/abrir');
  assert.equal(serverSrc.includes("id: 'warehouses_state'"), true, 'server.ts must persist warehouses_state in settings/company_ext');
  assert.equal(fs.existsSync('src/components/ThermalReceiptModal.tsx'), true, 'ThermalReceiptModal.tsx must exist');
  assert.equal(fs.existsSync('src/components/PosBalcaoPanel.tsx'), true, 'PosBalcaoPanel.tsx must exist');
  assert.equal(fs.existsSync('src/components/ArmazensPanel.tsx'), true, 'ArmazensPanel.tsx must exist');

  // 10. Fase 3 — Tabelas de Preços, Promoções, Encomendas & Rentabilidade
  const {
    addTabelaPreco,
    addPromocao,
    calcularPrecoAplicavel,
    addEncomenda,
    converterEncomendaEmVenda,
    getRelatorioRentabilidade
  } = await import('./src/db_tax');

  const tabVip = addTabelaPreco({
    codigo: 'TAB-VIP',
    nome: 'Clientes VIP',
    desconto_global_percentual: 10,
    precos_por_artigo: { [testArt.id]: 450 },
    ativa: true
  });
  const promoAtiva = addPromocao({
    nome: 'Promo Dezembro',
    tipo: 'percentual',
    valor: 10,
    data_inicio: '2026-12-01',
    data_fim: '2026-12-31',
    qtd_minima: 2,
    ativa: true
  });
  addPromocao({
    nome: 'Promo Expirada',
    tipo: 'percentual',
    valor: 50,
    data_inicio: '2025-01-01',
    data_fim: '2025-01-31',
    ativa: true
  });

  // Price override (450) without meeting promo min qty (1 < 2)
  const pQty1 = calcularPrecoAplicavel(testArt, {
    tabelaPrecoId: tabVip.id,
    quantidade: 1,
    data: '2026-12-26'
  });
  assert.equal(pQty1.preco_unitario_final, 450, 'VIP override price must be 450 MT when min qty not reached');
  assert.equal(pQty1.origem, 'tabela_artigo', 'Origin must be tabela_artigo');

  // Price override (450) + active promo 10% (qty 3 >= 2) -> 405 MT; expired 50% promo must be ignored
  const pQty3 = calcularPrecoAplicavel(testArt, {
    tabelaPrecoId: tabVip.id,
    quantidade: 3,
    data: '2026-12-26'
  });
  assert.equal(pQty3.preco_unitario_final, 405, 'VIP 450 minus active 10% promo must equal 405 MT');
  assert.equal(pQty3.promocao_id, promoAtiva.id, 'Active promotion must be selected');
  assert.equal(pQty3.origem, 'tabela_e_promocao', 'Origin must be tabela_e_promocao');

  // Encomenda -> Convert to FT -> Cannot double convert
  const enc = addEncomenda({
    tipo: 'Orcamento',
    cliente: 'Cliente Encomenda Lda',
    nuit_cliente: '400123456',
    data: '2026-12-26',
    validade: '2027-01-10',
    periodo: 'Dezembro 2026',
    vendedor: 'Ana Comercial',
    tabela_preco_id: tabVip.id,
    armazem_id: padrao.id,
    linhas: [
      {
        id: 'ln_enc_1',
        artigo_id: testArt.id,
        codigo: testArt.codigo,
        descricao: testArt.nome,
        unidade: 'Un',
        quantidade: 2,
        preco_unitario: 450,
        desconto_percentual: 0,
        taxa_iva: 16,
        subtotal_base: 900,
        valor_desconto: 0,
        valor_iva: 144,
        total_com_iva: 1044
      }
    ]
  });
  assert.equal(enc.estado, 'Rascunho', 'New quote must start as Rascunho');
  const conv = converterEncomendaEmVenda(enc.id, 'FT', { vendedor: 'Ana Comercial' });
  assert.equal(conv.encomenda.estado, 'Convertida', 'Converted quote must be marked Convertida');
  assert.equal(conv.encomenda.doc_convertido_numero, conv.venda.numero_factura, 'Quote must link converted FT number');
  assert.equal(conv.venda.vendedor, 'Ana Comercial', 'Converted sale must keep seller attribution');
  assert.throws(
    () => converterEncomendaEmVenda(enc.id, 'FR'),
    /convertida/i,
    'Double converting an already converted quote must throw'
  );

  // Profitability Report — verify NC deduction & seller commission
  const rent = getRelatorioRentabilidade('Dezembro 2026', 5);
  assert.ok(rent.resumo.total_documentos >= 1, 'Profitability report must include fiscal sales');
  assert.ok(rent.resumo.receita_liquida > 0, 'Profitability report must compute positive net revenue');
  const anaRow = rent.porVendedor.find(r => r.vendedor === 'Ana Comercial');
  assert.ok(anaRow, 'Profitability report must include seller Ana Comercial');
  assert.equal(anaRow.receita_liquida, 900, 'Seller Ana Comercial revenue must equal 900 MT');
  assert.equal(anaRow.comissao_estimada, 45, 'Seller commission at 5% of 900 MT must equal 45 MT');

  // Fase 3 Server route & persistence presence checks
  assert.equal(serverSrc.includes("'/api/tabelas-preco'"), true, 'server.ts must expose /api/tabelas-preco');
  assert.equal(serverSrc.includes("'/api/promocoes'"), true, 'server.ts must expose /api/promocoes');
  assert.equal(serverSrc.includes("'/api/encomendas/:id/converter'"), true, 'server.ts must expose /api/encomendas/:id/converter');
  assert.equal(serverSrc.includes("'/api/relatorios/rentabilidade'"), true, 'server.ts must expose /api/relatorios/rentabilidade');
  assert.equal(serverSrc.includes("id: 'price_lists_state'"), true, 'server.ts must persist price_lists_state in settings/company_ext');
  assert.equal(serverSrc.includes("id: 'promotions_state'"), true, 'server.ts must persist promotions_state in settings/company_ext');
  assert.equal(serverSrc.includes("id: 'orders_state'"), true, 'server.ts must persist orders_state in settings/company_ext');
  assert.equal(fs.existsSync('src/components/TabelasPromocoesPanel.tsx'), true, 'TabelasPromocoesPanel.tsx must exist');
  assert.equal(fs.existsSync('src/components/EncomendasPanel.tsx'), true, 'EncomendasPanel.tsx must exist');
  assert.equal(fs.existsSync('src/components/RentabilidadePanel.tsx'), true, 'RentabilidadePanel.tsx must exist');

  console.log('ALL SECURITY, ANTIVIRUS, FASE 1, FASE 2 & FASE 3 CHECKS PASSED.');
}

runSecurityTests().catch((err) => {
  console.error('SECURITY TEST FAILURE:', err);
  process.exit(1);
});
