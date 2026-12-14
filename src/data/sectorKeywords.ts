import { CompraItem, LivroCaixaItem, VendaItem } from '../types';

export type BusinessSectorId =
  | 'todos'
  | 'Comercio'
  | 'Construcao'
  | 'Tecnologia'
  | 'Restauracao'
  | 'Transporte'
  | 'Saude'
  | 'Agricultura'
  | 'Educacao'
  | 'Administracao';

export interface BusinessSectorDef {
  id: BusinessSectorId;
  label: string;
}

export const BUSINESS_SECTORS: BusinessSectorDef[] = [
  { id: 'todos', label: 'Todos os Sectores' },
  { id: 'Comercio', label: 'Comércio & Retalho' },
  { id: 'Construcao', label: 'Construção & Obras' },
  { id: 'Tecnologia', label: 'Tecnologia & Telecom' },
  { id: 'Restauracao', label: 'Restauração & Hotelaria' },
  { id: 'Transporte', label: 'Transporte & Logística' },
  { id: 'Saude', label: 'Saúde & Farmácia' },
  { id: 'Agricultura', label: 'Agricultura & Agro' },
  { id: 'Educacao', label: 'Educação & Consultoria' },
  { id: 'Administracao', label: 'Escritório & Energia' }
];

export interface SectorKeywordSuggestion {
  id: string;
  keyword: string;
  sector: Exclude<BusinessSectorId, 'todos'>;
  sectorLabel: string;
  tipo: 'compra' | 'venda' | 'caixa' | 'imobilizado' | 'ambos';
  categoriaCompra?: CompraItem['categoria'];
  categoriaVenda?: VendaItem['categoria'];
  categoriaCaixa?: LivroCaixaItem['categoria'];
  contaPgc?: string;
  unidade?: 'Un' | 'Cx' | 'Kg' | 'L' | 'Hr' | 'Mes';
  taxaIva?: 16 | 5 | 0;
  aliases: string[];
}

export const SECTOR_KEYWORDS: SectorKeywordSuggestion[] = [
  // COMÉRCIO & RETALHO
  {
    id: 'kw_com_1',
    keyword: 'Compra de mercadorias para revenda (Stock Geral)',
    sector: 'Comercio',
    sectorLabel: 'Comércio & Retalho',
    tipo: 'compra',
    categoriaCompra: 'Mercadorias',
    categoriaCaixa: 'Compra',
    contaPgc: '2.1.1',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['mercadoria', 'stock', 'revenda', 'armazem', 'produtos loja', 'mercearia']
  },
  {
    id: 'kw_com_2',
    keyword: 'Venda de mercadorias a retalho / balcão',
    sector: 'Comercio',
    sectorLabel: 'Comércio & Retalho',
    tipo: 'venda',
    categoriaVenda: 'Produtos',
    categoriaCaixa: 'Venda',
    contaPgc: '7.1.1',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['venda', 'retalho', 'balcao', 'produtos', 'loja', 'comercio']
  },
  {
    id: 'kw_com_3',
    keyword: 'Embalagens, caixas e sacos comerciais',
    sector: 'Comercio',
    sectorLabel: 'Comércio & Retalho',
    tipo: 'compra',
    categoriaCompra: 'Insumos',
    categoriaCaixa: 'Compra',
    contaPgc: '2.1.2',
    unidade: 'Cx',
    taxaIva: 16,
    aliases: ['embalagem', 'sacos', 'caixas', 'plastico', 'consumiveis loja']
  },
  {
    id: 'kw_com_4',
    keyword: 'Bebidas, sumos e água engarrafada',
    sector: 'Comercio',
    sectorLabel: 'Comércio & Retalho',
    tipo: 'ambos',
    categoriaCompra: 'Mercadorias',
    categoriaVenda: 'Produtos',
    categoriaCaixa: 'Venda',
    contaPgc: '7.1.1',
    unidade: 'Cx',
    taxaIva: 16,
    aliases: ['bebidas', 'refrigerantes', 'sumos', 'agua', 'cerveja', 'garrafas']
  },
  {
    id: 'kw_com_5',
    keyword: 'Géneros alimentícios básicos (arroz, óleo, açúcar, farinha)',
    sector: 'Comercio',
    sectorLabel: 'Comércio & Retalho',
    tipo: 'ambos',
    categoriaCompra: 'Mercadorias',
    categoriaVenda: 'Produtos',
    categoriaCaixa: 'Compra',
    contaPgc: '2.1.1',
    unidade: 'Kg',
    taxaIva: 0,
    aliases: ['arroz', 'oleo', 'acucar', 'farinha', 'alimentos', 'cesta basica']
  },
  {
    id: 'kw_com_6',
    keyword: 'Terminal POS / Leitores de código de barras e balanças',
    sector: 'Comercio',
    sectorLabel: 'Comércio & Retalho',
    tipo: 'compra',
    categoriaCompra: 'Equipamentos',
    contaPgc: '3.2.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['pos', 'balanca', 'codigo barras', 'caixa registadora', 'equipamento loja']
  },

  // CONSTRUÇÃO & OBRAS
  {
    id: 'kw_con_1',
    keyword: 'Cimento Portland 42.5N (Sacos 50kg)',
    sector: 'Construcao',
    sectorLabel: 'Construção & Obras',
    tipo: 'ambos',
    categoriaCompra: 'Insumos',
    categoriaVenda: 'Produtos',
    categoriaCaixa: 'Compra',
    contaPgc: '2.1.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['cimento', 'obra', 'ferragem', 'sacos', 'construcao', 'alvenaria']
  },
  {
    id: 'kw_con_2',
    keyword: 'Varão de ferro, aço nervurado e malha sol',
    sector: 'Construcao',
    sectorLabel: 'Construção & Obras',
    tipo: 'ambos',
    categoriaCompra: 'Insumos',
    categoriaVenda: 'Produtos',
    contaPgc: '2.1.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['ferro', 'varao', 'aco', 'malha', 'estrutura', 'armadura']
  },
  {
    id: 'kw_con_3',
    keyword: 'Areia lavada, pedra brita e blocos de cimento',
    sector: 'Construcao',
    sectorLabel: 'Construção & Obras',
    tipo: 'ambos',
    categoriaCompra: 'Insumos',
    categoriaVenda: 'Produtos',
    contaPgc: '2.1.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['areia', 'brita', 'pedra', 'blocos', 'tijolos', 'agregados']
  },
  {
    id: 'kw_con_4',
    keyword: 'Empreitada de construção civil / Remodelação de obra',
    sector: 'Construcao',
    sectorLabel: 'Construção & Obras',
    tipo: 'venda',
    categoriaVenda: 'Servicos',
    categoriaCaixa: 'Venda',
    contaPgc: '7.2',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['empreitada', 'obra', 'remodelacao', 'construcao', 'edificacao', 'contrato']
  },
  {
    id: 'kw_con_5',
    keyword: 'Tintas, vernizes, tubagem PVC e material eléctrico',
    sector: 'Construcao',
    sectorLabel: 'Construção & Obras',
    tipo: 'compra',
    categoriaCompra: 'Insumos',
    contaPgc: '2.1.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['tinta', 'verniz', 'pvc', 'tubos', 'cabos', 'material eletrico', 'acabamentos']
  },
  {
    id: 'kw_con_6',
    keyword: 'Aluguer de betoneira, andaimes e equipamento de obra',
    sector: 'Construcao',
    sectorLabel: 'Construção & Obras',
    tipo: 'compra',
    categoriaCompra: 'Renda',
    categoriaCaixa: 'Renda',
    contaPgc: '6.3.2.3.2',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['betoneira', 'andaime', 'aluguer', 'maquinas obra', 'gerador']
  },

  // TECNOLOGIA & TELECOM
  {
    id: 'kw_tec_1',
    keyword: 'Licenciamento de software ERP & Gestão Cloud',
    sector: 'Tecnologia',
    sectorLabel: 'Tecnologia & Telecom',
    tipo: 'ambos',
    categoriaCompra: 'Servicos',
    categoriaVenda: 'Servicos',
    categoriaCaixa: 'Servicos',
    contaPgc: '7.2',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['software', 'erp', 'licenca', 'cloud', 'sistema', 'subscricao', 'clickpay']
  },
  {
    id: 'kw_tec_2',
    keyword: 'Internet fibra empresarial e comunicações (Vodacom / Tmcel / Movitel)',
    sector: 'Tecnologia',
    sectorLabel: 'Tecnologia & Telecom',
    tipo: 'compra',
    categoriaCompra: 'Servicos',
    categoriaCaixa: 'Servicos',
    contaPgc: '6.3.2.2.4',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['internet', 'fibra', 'vodacom', 'tmcel', 'movitel', 'dados', 'telefone', 'recarga']
  },
  {
    id: 'kw_tec_3',
    keyword: 'Desenvolvimento web, aplicativos e suporte técnico TI',
    sector: 'Tecnologia',
    sectorLabel: 'Tecnologia & Telecom',
    tipo: 'venda',
    categoriaVenda: 'Servicos',
    categoriaCaixa: 'Venda',
    contaPgc: '7.2',
    unidade: 'Hr',
    taxaIva: 16,
    aliases: ['web', 'website', 'app', 'suporte ti', 'assistencia informatica', 'programacao']
  },
  {
    id: 'kw_tec_4',
    keyword: 'Computadores portáteis, monitores, servidores e impressoras',
    sector: 'Tecnologia',
    sectorLabel: 'Tecnologia & Telecom',
    tipo: 'ambos',
    categoriaCompra: 'Equipamentos',
    categoriaVenda: 'Produtos',
    contaPgc: '3.2.3',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['computador', 'laptop', 'pc', 'monitor', 'impressora', 'servidor', 'ups', 'hardware']
  },
  {
    id: 'kw_tec_5',
    keyword: 'Alojamento cloud, domínio .co.mz e certificados SSL',
    sector: 'Tecnologia',
    sectorLabel: 'Tecnologia & Telecom',
    tipo: 'compra',
    categoriaCompra: 'Servicos',
    contaPgc: '6.3.2',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['hosting', 'dominio', 'co.mz', 'servidor cloud', 'email corporativo']
  },

  // RESTAURAÇÃO & HOTELARIA
  {
    id: 'kw_res_1',
    keyword: 'Serviço de refeições, almoços e catering corporativo',
    sector: 'Restauracao',
    sectorLabel: 'Restauração & Hotelaria',
    tipo: 'venda',
    categoriaVenda: 'Servicos',
    categoriaCaixa: 'Venda',
    contaPgc: '7.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['refeicoes', 'almoco', 'catering', 'buffet', 'restaurante', 'eventos', 'jantar']
  },
  {
    id: 'kw_res_2',
    keyword: 'Ingredientes frescos, carnes, marisco e hortícolas',
    sector: 'Restauracao',
    sectorLabel: 'Restauração & Hotelaria',
    tipo: 'compra',
    categoriaCompra: 'Insumos',
    categoriaCaixa: 'Compra',
    contaPgc: '2.1.2',
    unidade: 'Kg',
    taxaIva: 16,
    aliases: ['carnes', 'frango', 'peixe', 'marisco', 'legumes', 'horticolas', 'cozinha']
  },
  {
    id: 'kw_res_3',
    keyword: 'Gás de cozinha (Botijas GLP), carvão e consumíveis de copa',
    sector: 'Restauracao',
    sectorLabel: 'Restauração & Hotelaria',
    tipo: 'compra',
    categoriaCompra: 'Insumos',
    contaPgc: '2.1.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['gas', 'glp', 'botija', 'carvao', 'guardanapos', 'descartaveis']
  },
  {
    id: 'kw_res_4',
    keyword: 'Alojamento hoteleiro e diárias de hospedagem',
    sector: 'Restauracao',
    sectorLabel: 'Restauração & Hotelaria',
    tipo: 'venda',
    categoriaVenda: 'Servicos',
    contaPgc: '7.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['hotel', 'quarto', 'hospedagem', 'diaria', 'pousada', 'lodge']
  },

  // TRANSPORTE & LOGÍSTICA
  {
    id: 'kw_tra_1',
    keyword: 'Combustível (Gasóleo / Gasolina) e lubrificantes de frota',
    sector: 'Transporte',
    sectorLabel: 'Transporte & Logística',
    tipo: 'compra',
    categoriaCompra: 'Transporte',
    categoriaCaixa: 'Compra',
    contaPgc: '6.3.2.1.3',
    unidade: 'L',
    taxaIva: 16,
    aliases: ['combustivel', 'gasoleo', 'diesel', 'gasolina', 'oleo motor', 'abastecimento', 'galp', 'petromoc']
  },
  {
    id: 'kw_tra_2',
    keyword: 'Serviço de transporte rodoviário de mercadorias e frete',
    sector: 'Transporte',
    sectorLabel: 'Transporte & Logística',
    tipo: 'ambos',
    categoriaCompra: 'Transporte',
    categoriaVenda: 'Servicos',
    categoriaCaixa: 'Servicos',
    contaPgc: '7.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['frete', 'transporte', 'carga', 'logistica', 'entrega', 'camiao', 'mudanca']
  },
  {
    id: 'kw_tra_3',
    keyword: 'Pneus, peças automóveis e manutenção de viaturas',
    sector: 'Transporte',
    sectorLabel: 'Transporte & Logística',
    tipo: 'compra',
    categoriaCompra: 'Transporte',
    categoriaCaixa: 'Servicos',
    contaPgc: '6.3.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['pneus', 'pecas', 'revisao', 'oficina', 'mecanica', 'viatura', 'bateria']
  },
  {
    id: 'kw_tra_4',
    keyword: 'Despacho aduaneiro, taxas portuárias e portagens',
    sector: 'Transporte',
    sectorLabel: 'Transporte & Logística',
    tipo: 'compra',
    categoriaCompra: 'Transporte',
    contaPgc: '6.8',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['despacho', 'alfandega', 'porto', 'portagem', 'aduaneiro', 'transitarios']
  },

  // SAÚDE & FARMÁCIA
  {
    id: 'kw_sau_1',
    keyword: 'Medicamentos e especialidades farmacêuticas (Isento CIVA)',
    sector: 'Saude',
    sectorLabel: 'Saúde & Farmácia',
    tipo: 'ambos',
    categoriaCompra: 'Mercadorias',
    categoriaVenda: 'Produtos',
    contaPgc: '2.1.1',
    unidade: 'Cx',
    taxaIva: 0,
    aliases: ['medicamentos', 'farmacia', 'remedios', 'comprimidos', 'antibioticos']
  },
  {
    id: 'kw_sau_2',
    keyword: 'Consultas médicas, exames e análises clínicas',
    sector: 'Saude',
    sectorLabel: 'Saúde & Farmácia',
    tipo: 'venda',
    categoriaVenda: 'Servicos',
    contaPgc: '7.2',
    unidade: 'Un',
    taxaIva: 5,
    aliases: ['consulta', 'clinica', 'medico', 'analises', 'laboratorio', 'exame']
  },
  {
    id: 'kw_sau_3',
    keyword: 'Luvas descartáveis, seringas, máscaras e material clínico',
    sector: 'Saude',
    sectorLabel: 'Saúde & Farmácia',
    tipo: 'compra',
    categoriaCompra: 'Insumos',
    contaPgc: '2.1.2',
    unidade: 'Cx',
    taxaIva: 16,
    aliases: ['luvas', 'seringas', 'mascaras', 'algodao', 'consumiveis clinicos', 'alcool']
  },

  // AGRICULTURA & AGRO-NEGÓCIO
  {
    id: 'kw_agr_1',
    keyword: 'Sementes certificadas, adubos, fertilizantes e fitossanitários',
    sector: 'Agricultura',
    sectorLabel: 'Agricultura & Agro',
    tipo: 'ambos',
    categoriaCompra: 'Insumos',
    categoriaVenda: 'Produtos',
    contaPgc: '2.1.2',
    unidade: 'Kg',
    taxaIva: 0,
    aliases: ['sementes', 'adubo', 'fertilizante', 'pesticida', 'herbicida', 'agricola']
  },
  {
    id: 'kw_agr_2',
    keyword: 'Ração animal, pintos e insumos pecuários / avicultura',
    sector: 'Agricultura',
    sectorLabel: 'Agricultura & Agro',
    tipo: 'ambos',
    categoriaCompra: 'Insumos',
    categoriaVenda: 'Produtos',
    contaPgc: '2.1.2',
    unidade: 'Kg',
    taxaIva: 0,
    aliases: ['racao', 'aviario', 'frangos', 'pecuaria', 'gado', 'milho']
  },
  {
    id: 'kw_agr_3',
    keyword: 'Venda de produção agrícola / colheita fresca',
    sector: 'Agricultura',
    sectorLabel: 'Agricultura & Agro',
    tipo: 'venda',
    categoriaVenda: 'Produtos',
    contaPgc: '7.1.1',
    unidade: 'Kg',
    taxaIva: 0,
    aliases: ['colheita', 'tomate', 'batata', 'cebola', 'milho', 'horticolas']
  },

  // EDUCAÇÃO & CONSULTORIA
  {
    id: 'kw_edu_1',
    keyword: 'Propinas, mensalidades escolares e taxas de formação',
    sector: 'Educacao',
    sectorLabel: 'Educação & Consultoria',
    tipo: 'venda',
    categoriaVenda: 'Servicos',
    categoriaCaixa: 'Venda',
    contaPgc: '7.2',
    unidade: 'Mes',
    taxaIva: 5,
    aliases: ['propinas', 'mensalidade', 'escola', 'curso', 'formacao', 'matricula']
  },
  {
    id: 'kw_edu_2',
    keyword: 'Honorários de contabilidade (OCAM), auditoria e assessoria fiscal',
    sector: 'Educacao',
    sectorLabel: 'Educação & Consultoria',
    tipo: 'ambos',
    categoriaCompra: 'Servicos',
    categoriaVenda: 'Servicos',
    categoriaCaixa: 'Servicos',
    contaPgc: '6.3.2.2.5',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['contabilidade', 'honorarios', 'ocam', 'auditoria', 'consultoria', 'juridico', 'advogado']
  },
  {
    id: 'kw_edu_3',
    keyword: 'Manuais didáticos, cadernos e material de formação',
    sector: 'Educacao',
    sectorLabel: 'Educação & Consultoria',
    tipo: 'compra',
    categoriaCompra: 'Insumos',
    contaPgc: '2.1.2',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['livros', 'manuais', 'cadernos', 'didatico', 'quadros', 'marcadores']
  },

  // ESCRITÓRIO, ENERGIA & ADMINISTRAÇÃO
  {
    id: 'kw_adm_1',
    keyword: 'Energia eléctrica (EDM / Compra de Credelec)',
    sector: 'Administracao',
    sectorLabel: 'Escritório & Energia',
    tipo: 'compra',
    categoriaCompra: 'Servicos',
    categoriaCaixa: 'Servicos',
    contaPgc: '6.3.2.1.2',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['energia', 'eletricidade', 'edm', 'credelec', 'luz']
  },
  {
    id: 'kw_adm_2',
    keyword: 'Água canalizada (FIPAG / Abastecimento de instalações)',
    sector: 'Administracao',
    sectorLabel: 'Escritório & Energia',
    tipo: 'compra',
    categoriaCompra: 'Servicos',
    categoriaCaixa: 'Servicos',
    contaPgc: '6.3.2.1.1',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['agua', 'fipag', 'consumo agua', 'saneamento']
  },
  {
    id: 'kw_adm_3',
    keyword: 'Renda mensal de escritório, armazém ou loja comercial',
    sector: 'Administracao',
    sectorLabel: 'Escritório & Energia',
    tipo: 'compra',
    categoriaCompra: 'Renda',
    categoriaCaixa: 'Renda',
    contaPgc: '6.3.2.3.2',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['renda', 'aluguer', 'arrendamento', 'escritorio', 'imovel', 'loja']
  },
  {
    id: 'kw_adm_4',
    keyword: 'Material de escritório (Resmas papel A4, toner, esferográficas)',
    sector: 'Administracao',
    sectorLabel: 'Escritório & Energia',
    tipo: 'compra',
    categoriaCompra: 'Insumos',
    categoriaCaixa: 'Compra',
    contaPgc: '2.1.2',
    unidade: 'Cx',
    taxaIva: 16,
    aliases: ['papel', 'resma', 'toner', 'tinteiro', 'canetas', 'economato', 'escritorio']
  },
  {
    id: 'kw_adm_5',
    keyword: 'Serviços de limpeza, higienização e segurança privada',
    sector: 'Administracao',
    sectorLabel: 'Escritório & Energia',
    tipo: 'compra',
    categoriaCompra: 'Servicos',
    categoriaCaixa: 'Servicos',
    contaPgc: '6.3.2',
    unidade: 'Mes',
    taxaIva: 16,
    aliases: ['limpeza', 'seguranca', 'guarda', 'vigilancia', 'detergentes']
  },
  {
    id: 'kw_adm_6',
    keyword: 'Mobiliário de escritório (Secretárias, cadeiras e arquivadores)',
    sector: 'Administracao',
    sectorLabel: 'Escritório & Energia',
    tipo: 'compra',
    categoriaCompra: 'Equipamentos',
    contaPgc: '3.2.3',
    unidade: 'Un',
    taxaIva: 16,
    aliases: ['mobiliario', 'secretaria', 'cadeira', 'armario', 'ar condicionado', 'moveis']
  },
  {
    id: 'kw_adm_7',
    keyword: 'Taxas municipais, alvará comercial e imposto de selo',
    sector: 'Administracao',
    sectorLabel: 'Escritório & Energia',
    tipo: 'caixa',
    categoriaCompra: 'Outros',
    categoriaCaixa: 'INSS_IRPS',
    contaPgc: '6.8',
    unidade: 'Un',
    taxaIva: 0,
    aliases: ['licenca', 'alvara', 'taxa municipal', 'conselho municipal', 'selo', 'bau']
  },
  {
    id: 'kw_adm_8',
    keyword: 'Comissões bancárias e manutenção de conta (BIM / BCI / M-Pesa)',
    sector: 'Administracao',
    sectorLabel: 'Escritório & Energia',
    tipo: 'caixa',
    categoriaCompra: 'Outros',
    categoriaCaixa: 'Outros',
    contaPgc: '6.9',
    unidade: 'Mes',
    taxaIva: 0,
    aliases: ['comissao bancaria', 'banco', 'bim', 'bci', 'standard bank', 'm-pesa', 'e-mola']
  }
];

export function normalizeSearchText(val: string): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterSectorKeywords(params: {
  query: string;
  sector?: BusinessSectorId;
  context?: 'compra' | 'venda' | 'caixa' | 'imobilizado' | 'todos';
  limit?: number;
}): SectorKeywordSuggestion[] {
  const { query, sector = 'todos', context = 'todos', limit = 10 } = params;
  const q = normalizeSearchText(query);

  const pool = SECTOR_KEYWORDS.filter(item => {
    if (sector !== 'todos' && item.sector !== sector) return false;
    if (context === 'compra' && !['compra', 'ambos'].includes(item.tipo)) return false;
    if (context === 'venda' && !['venda', 'ambos'].includes(item.tipo)) return false;
    if (context === 'caixa' && !['caixa', 'compra', 'venda', 'ambos'].includes(item.tipo)) return false;
    return true;
  });

  if (!q) {
    return pool.slice(0, limit);
  }

  const scored = pool
    .map(item => {
      const kwNorm = normalizeSearchText(item.keyword);
      const secNorm = normalizeSearchText(item.sectorLabel);
      const aliasesNorm = item.aliases.map(normalizeSearchText);

      let score = 0;
      if (kwNorm.startsWith(q)) {
        score = 100;
      } else if (kwNorm.split(/\s+/).some(word => word.startsWith(q))) {
        score = 85;
      } else if (aliasesNorm.some(a => a.startsWith(q))) {
        score = 80;
      } else if (kwNorm.includes(q)) {
        score = 60;
      } else if (aliasesNorm.some(a => a.includes(q))) {
        score = 50;
      } else if (secNorm.includes(q)) {
        score = 30;
      }

      return { item, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.keyword.localeCompare(b.item.keyword));

  return scored.slice(0, limit).map(x => x.item);
}
