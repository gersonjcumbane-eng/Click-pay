/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface FaltaItem {
  id: string;
  data: string;
  tipo: 'Injustificada' | 'Doenca' | 'Casamento' | 'Nojo' | 'Academica' | 'Maternidade_Paternidade' | 'Outra_Justificada';
  remunerada: boolean;
  dias: number;
  documentoRef?: string;
  observacao?: string;
}

export interface Employee {
  id: string;
  nome: string;
  nuit: string;
  inss_numero: string;
  cargo: string;
  salario_base: number;
  numero_dependentes: number;
  carteira_movel: string;
  tipo_contrato?: 'Indeterminado' | 'Prazo Certo' | 'Prazo Incerto';
  data_inicio?: string;
  data_fim?: string;
  cargo_complexo?: boolean;
  faltas_historico?: FaltaItem[];
  timesheet?: Record<string, 'Presenca' | 'Falta_Justificada' | 'Falta_Injustificada' | 'Descanso'>;
}

export interface CompanyData {
  nome: string;
  nuit: string;
  endereco: string;
  pais?: string;
  provincia?: string;
  distrito?: string;
  regime_iva?: string;
  sector_negocio?: string;
  tamanho_empresa?: string;
  regime_fiscal_pme?: string;
  nuel?: string;
  email?: string;
  telefone?: string;
  logo?: string;
  subscription_status?: 'ativo' | 'suspenso' | 'pendente';
  subscription_plan?: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  next_billing_date?: string;
  fee_base?: number;
  fee_por_slip?: number;
}

export interface PayrollCalculation {
  salarioBase: number;
  descontoFaltas: number;
  diasFaltas: number;
  inssTrabalhador: number;
  inssEmpresa: number;
  salarioTributavel: number;
  irpsConstatado: number;
  totalDescontos: number;
  salarioLiquido: number;
  ipaDesconto: number;
  periodo: string;
  descontoVales?: number;
}

export interface ConfigFiscal {
  taxa_inss_trabalhador: number;
  taxa_inss_entidade: number;
  valor_ipa_mensal: number;
  divisor_dias_faltas?: number;
  formula_faltas_modelo?: string;
  formula_irps_modelo?: string;
  escaloes_irps?: EscalaoFiscalMoz[];
}

export interface EscalaoIRPS {
  limite_minimo: number;
  limite_maximo: number | null;
  coeficiente_taxa: number;
  valores_base_por_dependente: {
    dep_0: number;
    dep_1: number;
    dep_2: number;
    dep_3: number;
    dep_4_mais: number;
  };
  valor_fixo_intervalo: number;
  parcela_base_0_dep: number;
  parcela_1_dep: number;
  parcela_2_dep: number;
  parcela_3_dep: number;
  parcela_4_mais_dep: number;
}

export interface EscalaoFiscalMoz {
  intervalo: string;
  limite_minimo: number;
  limite_maximo: number | null;
  valor_fixo_irps: number;
  coeficiente_taxa: number;
  deducao_por_dependente: {
    dep_0: number;
    dep_1: number;
    dep_2: number;
    dep_3: number;
    dep_4_mais: number;
  };
}

export interface PayrollSummary {
  periodoAtual: string;
  kpis: {
    custoEmpresaTotal: number;
    totalPagoAosFuncionarios: number;
    retencaoEstadoTotal: number;
  };
  dadosParaGraficoPizza: {
    labels: string[];
    valoresEmMeticais: number[];
  };
  historicoOperacoes?: any[];
}

export interface PaymentLog {
  id: string;
  employeeId: string;
  employeeName: string;
  carteira_movel: string;
  salarioLiquido: number;
  status: 'Pendente' | 'Processado' | 'Erro' | 'Liquidado';
  periodo: string;
  timestamp: string;
  txId?: string;
}

export type TipoDocumentoFiscal = 'FT' | 'FR' | 'VD' | 'NC' | 'ND' | 'GR' | 'GT' | 'PF' | 'RC';

export type MetodoPagamentoComercial =
  | 'Caixa'
  | 'M-Pesa'
  | 'E-Mola'
  | 'TPA'
  | 'Transferencia_Bancaria'
  | 'Outro';

export interface LinhaDocumentoItem {
  id: string;
  artigo_id?: string;
  codigo?: string;
  descricao: string;
  unidade?: string;
  quantidade: number;
  preco_unitario: number;
  desconto_percentual?: number;
  taxa_iva: number;
  subtotal_base: number;
  valor_desconto?: number;
  valor_iva: number;
  total_com_iva: number;
  categoria?: VendaItem['categoria'];
}

export interface PagamentoDocumentoItem {
  id: string;
  recibo_numero: string;
  data: string;
  valor: number;
  metodo: MetodoPagamentoComercial;
  referencia?: string;
  observacao?: string;
  caixa_id?: string;
}

export interface ContaCorrenteMovimento {
  id: string;
  data: string;
  numero_documento: string;
  tipo_documento: TipoDocumentoFiscal;
  descricao: string;
  debito: number;
  credito: number;
  saldo_acumulado: number;
  estado: string;
  doc_id: string;
  recibo_numero?: string;
  dias_atraso?: number;
}

export interface ContaCorrenteResumo {
  chave: string;
  terceiro_id?: string;
  cliente: string;
  nuit: string;
  total_facturado: number;
  total_notas_debito: number;
  total_notas_credito: number;
  total_pago: number;
  saldo_devedor: number;
  qtd_documentos_abertos: number;
  aging: {
    d0_30: number;
    d31_60: number;
    d61_90: number;
    d90_mais: number;
  };
  ultima_movimentacao: string;
}

export interface TerceiroItem {
  id: string;
  codigo: string;
  tipo: 'Cliente' | 'Fornecedor' | 'Ambos';
  nome: string;
  nuit: string;
  email?: string;
  telefone?: string;
  endereco?: string;
  provincia?: string;
  condicao_pagamento?: 'Pronto' | '15 Dias' | '30 Dias';
  limite_credito?: number;
  tabela_preco_id?: string;
  observacoes?: string;
}

export interface ArmazemItem {
  id: string;
  codigo: string;
  nome: string;
  localizacao?: string;
  responsavel?: string;
  padrao?: boolean;
  ativo: boolean;
  created_at: string;
}

export type TipoMovimentoStock =
  | 'Entrada'
  | 'Saida'
  | 'Transferencia'
  | 'Ajuste'
  | 'Venda'
  | 'Anulacao';

export interface MovimentoStockItem {
  id: string;
  data: string;
  tipo: TipoMovimentoStock;
  artigo_id: string;
  artigo_codigo: string;
  artigo_nome: string;
  armazem_origem_id?: string;
  armazem_origem_nome?: string;
  armazem_destino_id?: string;
  armazem_destino_nome?: string;
  quantidade: number;
  saldo_apos: number;
  motivo: string;
  documento_ref?: string;
  criado_por?: string;
  created_at: string;
}

export interface SessaoPosItem {
  id: string;
  numero_sessao: string;
  armazem_id: string;
  armazem_nome?: string;
  operador: string;
  aberto_em: string;
  fechado_em?: string;
  estado: 'Aberta' | 'Fechada';
  fundo_maneio: number;
  total_vendas: number;
  total_por_metodo: Partial<Record<MetodoPagamentoComercial, number>>;
  qtd_documentos: number;
  valor_esperado_caixa?: number;
  valor_contado?: number;
  diferenca_caixa?: number;
  observacoes?: string;
}

export interface ArtigoItem {
  id: string;
  codigo: string;
  codigo_barras?: string;
  nome: string;
  tipo: 'Produto' | 'Servico';
  unidade: 'Un' | 'Kg' | 'L' | 'Hr' | 'Mes' | 'Cx';
  preco_compra: number;
  preco_venda: number;
  stock_atual: number;
  stock_minimo: number;
  stock_por_armazem?: Record<string, number>;
  taxa_iva: number;
  categoria_venda?: VendaItem['categoria'];
  categoria_compra?: CompraItem['categoria'];
  ativo?: boolean;
}

export interface CompraItem {
  id: string;
  fornecedor: string;
  nuit_fornecedor: string;
  numero_factura: string;
  tipo_documento?: 'FT' | 'FR' | 'VD' | 'NC';
  data: string;
  descricao: string;
  categoria: 'Mercadorias' | 'Insumos' | 'Equipamentos' | 'Servicos' | 'Renda' | 'Transporte' | 'Outros';
  valor_base: number;
  taxa_iva: number;
  valor_iva: number;
  total_com_iva: number;
  estado: 'Pendente' | 'Pago' | 'Cancelado';
  metodo_pagamento: MetodoPagamentoComercial;
  periodo: string;
  terceiro_id?: string;
  artigo_id?: string;
  quantidade?: number;
  recibo_numero?: string;
  data_liquidacao?: string;
}

export interface VendaItem {
  id: string;
  cliente: string;
  nuit_cliente: string;
  numero_factura: string;
  tipo_documento?: TipoDocumentoFiscal;
  data: string;
  data_vencimento?: string;
  descricao: string;
  categoria: 'Produtos' | 'Servicos' | 'Consultoria' | 'Assinatura' | 'Outros';
  valor_base: number;
  valor_desconto?: number;
  taxa_iva: number;
  valor_iva: number;
  total_com_iva: number;
  estado: 'Pendente' | 'Parcial' | 'Cobrado' | 'Anulado';
  metodo_recebimento: MetodoPagamentoComercial;
  periodo: string;
  terceiro_id?: string;
  artigo_id?: string;
  quantidade?: number;
  linhas?: LinhaDocumentoItem[];
  pagamentos?: PagamentoDocumentoItem[];
  valor_pago?: number;
  saldo_pendente?: number;
  recibo_numero?: string;
  data_liquidacao?: string;
  doc_origem_id?: string;
  doc_origem_numero?: string;
  hash_controlo?: string;
  emitido_em?: string;
  imutavel?: boolean;
  motivo_anulacao?: string;
  anulado_em?: string;
  observacoes?: string;
  local_carga?: string;
  local_descarga?: string;
  matricula_viatura?: string;
  referencia_pagamento?: string;
  armazem_id?: string;
  pos_sessao_id?: string;
  valor_entregue?: number;
  troco?: number;
  vendedor?: string;
  tabela_preco_id?: string;
  promocao_id?: string;
  comissao_percentual?: number;
}

export interface LivroCaixaItem {
  id: string;
  data: string;
  tipo: 'Entrada' | 'Saida';
  descricao: string;
  categoria: 'Venda' | 'Compra' | 'Salarios' | 'INSS_IRPS' | 'Renda' | 'Servicos' | 'Aporte_Capital' | 'Outros';
  valor: number;
  metodo: 'Caixa' | 'M-Pesa' | 'E-Mola' | 'TPA' | 'Transferencia_Bancaria' | 'Outro';
  referencia_origem?: string;
  documento_ref?: string;
  entidade?: string;
  terceiro?: string;
  nuit_terceiro?: string;
  periodo: string;
}

export interface ApuramentoIVA {
  periodo: string;
  totalVendasBase: number;
  ivaLiquidadoVendas: number;
  totalComprasBase: number;
  ivaDeductivelCompras: number;
  saldoIVA: number;
  regimeFiscal?: string;
  ispcEstimado?: number;
}

export interface ApuramentoISPC {
  periodo: string;
  trimestreLabel: string;
  volumeNegociosBase: number;
  volumeNegociosTotal: number;
  taxaIspc: number;
  impostoISPC: number;
  modelo: 'Modelo 30';
  enquadradoLimiteAnual: boolean;
}

// MÓDULO INTEGRADO CRM & VENDAS INTERFACES
export interface LeadItem {
  id: string;
  empresa_nome: string;
  nuit: string;
  contacto_nome: string;
  email: string;
  telefone: string;
  estagio: 'Prospecto' | 'Qualificado' | 'Proposta_Enviada' | 'Negociacao' | 'Fechado_Ganho' | 'Perdido';
  valor_estimado: number;
  probabilidade: number;
  origem: 'Website' | 'Indicação' | 'Redes Sociais' | 'Campanha' | 'Outro';
  vendedor: string;
  data_criacao: string;
  data_fecho_estimada: string;
  notas?: string;
}

export interface PropostaItem {
  id: string;
  numero_proposta: string;
  lead_id?: string;
  cliente_nome: string;
  nuit_cliente: string;
  email_cliente?: string;
  telefone_cliente?: string;
  data_emissao: string;
  data_validade: string;
  itens: {
    descricao: string;
    quantidade: number;
    preco_unitario: number;
    taxa_iva: number;
    desconto_percentual: number;
    total: number;
  }[];
  subtotal: number;
  valor_desconto: number;
  valor_iva: number;
  total_geral: number;
  condicoes_pagamento: string;
  estado: 'Rascunho' | 'Enviada' | 'Aprovada' | 'Rejeitada' | 'Convertida_Em_Venda';
  vendedor: string;
  venda_id_associada?: string;
  periodo: string;
}

export interface ContratoComercialItem {
  id: string;
  numero_contrato: string;
  cliente_nome: string;
  nuit_cliente: string;
  proposta_id_origem?: string;
  data_inicio: string;
  data_fim: string;
  valor_total: number;
  faturamento_mensal: number;
  ciclo_faturamento: 'Mensal' | 'Trimestral' | 'Anual' | 'Unico';
  estado: 'Ativo' | 'Em_Renovacao' | 'Finalizado' | 'Cancelado';
  vendedor: string;
  observacoes?: string;
}

// =========================================================================
// MÓDULO ESCRITÓRIO DE CONTABILIDADE & GESTÃO EMPRESARIAL (PGC-NIRF / MPME)
// =========================================================================

export interface CentroCustoItem {
  id: string;
  codigo: string;
  nome: string;
  responsavel?: string;
  orcamento_mensal?: number;
  ativo: boolean;
}

export interface LinhaDiarioContabil {
  id: string;
  conta_codigo: string;
  conta_nome: string;
  tipo: 'DEBITO' | 'CREDITO';
  valor: number;
  terceiro_nome?: string;
  centro_custo?: string;
}

export interface LancamentoContabilItem {
  id: string;
  numero_lancamento: string;
  data: string;
  periodo: string;
  diario: 'Abertura' | 'Operacoes_Diversas' | 'Bancos_Caixa' | 'Amortizacoes' | 'Salarios' | 'Apuramento_Fecho';
  documento_ref: string;
  descricao: string;
  centro_custo?: string;
  linhas: LinhaDiarioContabil[];
  total_debito: number;
  total_credito: number;
  equilibrado: boolean;
  origem?: 'Manual' | 'Automatico_Amortizacao' | 'Automatico_Reconciliacao' | 'Automatico_Fecho';
  criado_por?: string;
  created_at: string;
}

export interface AtivoImobilizadoItem {
  id: string;
  codigo: string;
  descricao: string;
  categoria_pgc: '3.2.1' | '3.2.2' | '3.2.3' | '3.2.4' | '3.2.6' | '3.3.5';
  data_aquisicao: string;
  fornecedor?: string;
  documento_aquisicao?: string;
  valor_aquisicao: number;
  valor_residual: number;
  taxa_amortizacao_anual: number; // % segundo Decreto nº 28/2014 Moçambique
  amortizacao_acumulada: number;
  estado: 'Ativo' | 'Totalmente_Amortizado' | 'Abatido';
  centro_custo?: string;
  ultimo_periodo_amortizado?: string;
}

export interface MovimentoExtratoBancario {
  id: string;
  conta_bancaria: string;
  data: string;
  periodo: string;
  referencia_bancaria: string;
  descricao_extrato: string;
  tipo: 'Credito' | 'Debito'; // Credito = Entrada na conta, Debito = Saida da conta
  valor: number;
  estado_reconciliacao: 'Pendente' | 'Conciliado';
  caixa_id_vinculado?: string;
  observacao?: string;
}

export interface ObrigacaoFiscalItem {
  id: string;
  periodo: string;
  codigo_obrigacao: 'INSS_SISSMO' | 'IRPS_M19' | 'IVA_MODELO_A' | 'ISPC_M30' | 'IRPC_M20' | 'FECHO_PGC';
  titulo: string;
  entidade: 'AT Moçambique' | 'INSS Moçambique' | 'Interno PGC';
  data_limite: string;
  valor_apurado: number;
  estado: 'Pendente' | 'Em_Preparacao' | 'Submetida' | 'Paga';
  referencia_guia?: string;
  data_entrega?: string;
  notas?: string;
}

export interface PeriodoFechoItem {
  periodo: string;
  fechado: boolean;
  fechado_em?: string;
  fechado_por?: string;
  observacoes?: string;
}

export interface OrcamentoLinhaItem {
  id: string;
  periodo: string;
  rubrica: 'Vendas_Mercadorias' | 'Prestacao_Servicos' | 'CMVMC' | 'FST' | 'Gastos_Pessoal' | 'Amortizacoes' | 'Investimentos';
  rotulo: string;
  tipo: 'Rendimento' | 'Gasto' | 'Investimento';
  valor_orcado: number;
  centro_custo?: string;
}

export interface RazaoContaMovimento {
  id: string;
  data: string;
  documento: string;
  origem: string;
  descricao: string;
  debito: number;
  credito: number;
  saldo_acumulado: number;
}

export interface ExtratoMovimentoGeralItem {
  id: string;
  data: string;
  periodo: string;
  documento: string;
  entidade: string;
  origem: 'Livro de Caixa' | 'Compras' | 'Facturação' | 'Diário Geral' | 'Folha Salarial';
  conta_pgc: string;
  descricao: string;
  tipo: 'Entrada_Debito' | 'Saida_Credito';
  valor_entrada: number;
  valor_saida: number;
  saldo_acumulado: number;
}

export interface IndicadoresGestao {
  periodo: string;
  liquidezGeral: number;
  liquidezReduzida: number;
  margemBrutaPct: number;
  margemOperacionalPct: number;
  margemLiquidaPct: number;
  autonomiaFinanceiraPct: number;
  endividamentoPct: number;
  pontoCriticoVendas: number;
  prazoMedioRecebimentoDias: number;
  prazoMedioPagamentoDias: number;
}

// =========================================================================
// FASE 3: TABELAS DE PREÇOS, PROMOÇÕES, ENCOMENDAS & RENTABILIDADE
// =========================================================================

export interface TabelaPrecoItem {
  id: string;
  codigo: string;
  nome: string;
  descricao?: string;
  desconto_global_percentual: number;
  precos_por_artigo?: Record<string, number>;
  ativa: boolean;
  padrao?: boolean;
  created_at: string;
}

export interface PromocaoItem {
  id: string;
  nome: string;
  descricao?: string;
  tipo: 'percentual' | 'valor_fixo';
  valor: number;
  data_inicio: string;
  data_fim: string;
  artigo_ids?: string[];
  qtd_minima?: number;
  ativa: boolean;
  created_at: string;
}

export interface EncomendaItem {
  id: string;
  numero_encomenda: string;
  tipo: 'Orcamento' | 'Encomenda';
  cliente: string;
  nuit_cliente: string;
  terceiro_id?: string;
  data: string;
  validade?: string;
  linhas: LinhaDocumentoItem[];
  valor_base: number;
  valor_desconto: number;
  valor_iva: number;
  total_com_iva: number;
  estado: 'Rascunho' | 'Aprovada' | 'Convertida' | 'Cancelada';
  doc_convertido_id?: string;
  doc_convertido_numero?: string;
  vendedor?: string;
  tabela_preco_id?: string;
  armazem_id?: string;
  observacoes?: string;
  periodo: string;
  created_at?: string;
}

export interface PrecoAplicavelResult {
  preco_base: number;
  preco_unitario_final: number;
  desconto_percentual: number;
  origem: 'padrao' | 'tabela_artigo' | 'tabela_global' | 'promocao' | 'tabela_e_promocao';
  tabela_preco_id?: string;
  tabela_preco_nome?: string;
  promocao_id?: string;
  promocao_nome?: string;
}

export interface RentabilidadeProdutoRow {
  artigo_id: string;
  codigo: string;
  nome: string;
  tipo: 'Produto' | 'Servico';
  unidades_vendidas: number;
  receita_liquida: number;
  custo_total: number;
  margem_bruta: number;
  margem_percentual: number;
}

export interface RentabilidadeVendedorRow {
  vendedor: string;
  documentos: number;
  unidades_vendidas: number;
  receita_liquida: number;
  custo_total: number;
  margem_bruta: number;
  margem_percentual: number;
  taxa_comissao_media: number;
  comissao_estimada: number;
}

export interface RentabilidadeResumo {
  periodo: string;
  receita_liquida: number;
  custo_total: number;
  margem_bruta: number;
  margem_percentual: number;
  total_unidades: number;
  total_documentos: number;
  total_notas_credito: number;
  total_comissoes: number;
}

export interface RelatorioRentabilidade {
  resumo: RentabilidadeResumo;
  porProduto: RentabilidadeProdutoRow[];
  porVendedor: RentabilidadeVendedorRow[];
}
