import { CompraItem, VendaItem, LivroCaixaItem, Employee, LancamentoContabilItem } from './types';

export interface LinhaLancamentoPGC {
  contaCodigo: string;
  contaNome: string;
  tipo: 'DEBITO' | 'CREDITO';
  valor: number;
  descricaoDetalhada: string;
}

export interface ClassificacaoPGCResultado {
  valido: boolean;
  erros: string[];
  alertas: string[];
  totalDebito: number;
  totalCredito: number;
  equilibrado: boolean;
  linhas: LinhaLancamentoPGC[];
  resumoLancamento: {
    tipoOperacao: 'COMPRA' | 'VENDA';
    documentoRef: string;
    entidade: string;
    nuit: string;
    data: string;
    valorBase: number;
    valorIva: number;
    totalGeral: number;
  };
}

export type NivelContaPGC = 'Integradora' | 'Movimento' | 'Apuramento';

export interface PgcConta {
  codigo: string;
  nome: string;
  classe: number;
  classeNome: string;
  natureza: 'Devedora' | 'Credora' | 'Mista';
  tipo: 'Patrimonial' | 'Resultados' | 'Disponibilidades';
  nivel?: NivelContaPGC;
  descricao: string;
  regrasLancamento: string;
}

export interface PgcContaComSaldo extends PgcConta {
  nivel: NivelContaPGC;
  debito: number;
  credito: number;
  saldoDevedor: number;
  saldoCredor: number;
  saldoLiquido: number;
}

/**
 * Função de validação e classificação contabilística automática (Débito / Crédito)
 * em estrita conformidade com as normas do PGC-NIRF de Moçambique (Decreto 70/2009)
 */
export function validarEClassificarLancamentoPGC(
  tipo: 'compra' | 'venda',
  dados: {
    fornecedor?: string;
    cliente?: string;
    nuit_fornecedor?: string;
    nuit_cliente?: string;
    nuit?: string;
    numero_factura?: string;
    tipo_documento?: string;
    data?: string;
    descricao?: string;
    categoria?: string;
    valor_base: number;
    taxa_iva: number;
    estado?: string;
    metodo_pagamento?: string;
    metodo_recebimento?: string;
  }
): ClassificacaoPGCResultado {
  const erros: string[] = [];
  const alertas: string[] = [];
  const linhas: LinhaLancamentoPGC[] = [];

  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const valorBase = round2(Number(dados.valor_base) || 0);
  const taxaIva = Number(dados.taxa_iva) || 0;
  const valorIvaCalculado = round2((valorBase * taxaIva) / 100);
  const totalGeral = round2(valorBase + valorIvaCalculado);

  const tipoDoc = String(dados.tipo_documento || 'FT').toUpperCase().trim();
  const isNotaCredito = tipoDoc === 'NC';
  const isProForma = tipoDoc === 'PF' || tipoDoc === 'GR' || tipoDoc === 'GT';

  const entidade = (tipo === 'compra' ? dados.fornecedor : dados.cliente) || 'Consumidor / Terceiro';
  const nuit = (tipo === 'compra' ? dados.nuit_fornecedor : dados.nuit_cliente) || dados.nuit || 'Consumidor Final';
  const documentoRef = dados.numero_factura || (tipo === 'compra' ? `${tipoDoc}-COMP-PROVISORIA` : `${tipoDoc}-VD-PROVISORIA`);
  const data = dados.data || new Date().toISOString().split('T')[0];
  const descricao = dados.descricao || (tipo === 'compra' ? 'Aquisição Operacional' : 'Facturação / Prestação de Serviços');
  const estado = dados.estado || (tipo === 'compra' ? 'Pago' : 'Cobrado');
  const metodo = (tipo === 'compra' ? dados.metodo_pagamento : dados.metodo_recebimento) || 'Transferencia_Bancaria';

  // Validações básicas de requisitos PGC e tributários
  if (valorBase <= 0) {
    erros.push('O valor base do documento deve ser estritamente superior a 0,00 MT.');
  }

  if (tipo === 'compra' && (!dados.fornecedor || dados.fornecedor.trim() === '')) {
    erros.push('O nome do fornecedor é obrigatório para a classificação do passivo/gasto no PGC (Conta 4.2).');
  }

  if (tipo === 'venda' && (!dados.cliente || dados.cliente.trim() === '')) {
    erros.push('O nome do cliente é obrigatório para a classificação do activo/rendimento no PGC (Conta 4.1).');
  }

  if (taxaIva !== 0 && taxaIva !== 5 && taxaIva !== 16) {
    alertas.push(`Taxa de IVA de ${taxaIva}% difere das taxas legais em Moçambique: 16% (Geral), 5% (Reduzida Saúde/Ensino Art. 17º-A) ou 0% (Isento/ISPC).`);
  }

  if (nuit && nuit !== 'Consumidor Final' && !/^\d{9}$/.test(nuit.replace(/\s+/g, ''))) {
    alertas.push(`NUIT "${nuit}" não possui o formato padrão de 9 dígitos da Autoridade Tributária de Moçambique.`);
  }

  if (tipoDoc === 'PF') {
    alertas.push('Factura Pró-Forma (PF) serve apenas para orçamentação: não gera lançamento contabilístico nem IVA fiscal no PGC até ser facturada.');
  } else if (tipoDoc === 'GR' || tipoDoc === 'GT') {
    alertas.push(`${tipoDoc === 'GR' ? 'Guia de Remessa (GR)' : 'Guia de Transporte (GT)'}: documento de circulação/entrega de bens — não gera IVA nem proveito até ser convertido em Factura (FT/FR).`);
  } else if (tipoDoc === 'ND') {
    alertas.push('Nota de Débito (ND): acrescenta valor/encargo à dívida do cliente (Conta 4.1.1) e liquida IVA correspondente.');
  }

  const pushLinha = (
    contaCodigo: string,
    contaNome: string,
    tipoOriginal: 'DEBITO' | 'CREDITO',
    valor: number,
    descricaoDetalhada: string
  ) => {
    const tipoEfetivo: 'DEBITO' | 'CREDITO' = isNotaCredito
      ? (tipoOriginal === 'DEBITO' ? 'CREDITO' : 'DEBITO')
      : tipoOriginal;
    linhas.push({
      contaCodigo,
      contaNome,
      tipo: tipoEfetivo,
      valor: round2(valor),
      descricaoDetalhada: isNotaCredito ? `[Estorno NC] ${descricaoDetalhada}` : descricaoDetalhada
    });
  };

  if (tipo === 'compra') {
    const categoria = dados.categoria || 'Insumos';

    let contaCustoCodigo = '2.1.1';
    let contaCustoNome = '2.1.1 — Mercadorias (Compras)';
    if (categoria === 'Renda') {
      contaCustoCodigo = '6.3.2.3.2';
      contaCustoNome = '6.3.2.3.2 — Rendas e alugueres';
    } else if (categoria === 'Transporte') {
      contaCustoCodigo = '6.3.2.1.3';
      contaCustoNome = '6.3.2.1.3 — Combustíveis e Transportes';
    } else if (categoria === 'Servicos' || categoria === 'Outros') {
      contaCustoCodigo = '6.3.2';
      contaCustoNome = '6.3.2 — Fornecimentos e Serviços de Terceiros (FST)';
    } else if (categoria === 'Equipamentos' || categoria === 'Equipamento') {
      contaCustoCodigo = '3.2.2';
      contaCustoNome = '3.2.2 — Activos Tangíveis - Equipamento Básico e Instalações';
    } else if (categoria === 'Insumos') {
      contaCustoCodigo = '2.1.2';
      contaCustoNome = '2.1.2 — Matérias-primas, Auxiliares e Materiais';
    } else if (categoria === 'Mercadorias') {
      contaCustoCodigo = '2.1.1';
      contaCustoNome = '2.1.1 — Mercadorias (Compras)';
    }

    pushLinha(
      contaCustoCodigo,
      contaCustoNome,
      'DEBITO',
      valorBase,
      `Reconhecimento do gasto/matéria-prima de ${descricao} (${documentoRef})`
    );

    if (valorIvaCalculado > 0) {
      pushLinha(
        '4.4.3.2',
        `4.4.3.2 — Estado: IVA Dedutível (${taxaIva}%)`,
        'DEBITO',
        valorIvaCalculado,
        `Apuramento do IVA Suportado dedutível junto da AT de Moçambique`
      );
    }

    if (estado === 'Pendente') {
      pushLinha(
        '4.2.1',
        `4.2.1 — Fornecedores C/C (${entidade})`,
        'CREDITO',
        totalGeral,
        `Reconhecimento da obrigação a pagar ao fornecedor ${entidade}`
      );
    } else {
      if (metodo === 'Caixa') {
        pushLinha(
          '1.1',
          '1.1 — Caixa Geral (Numerário)',
          'CREDITO',
          totalGeral,
          `Saída de numerário para liquidação da compra ${documentoRef}`
        );
      } else {
        pushLinha(
          '1.2.1',
          '1.2.1 — Bancos e Carteiras Móveis (Millennium BIM/BCI/M-Pesa/e-Mola)',
          'CREDITO',
          totalGeral,
          `Saída de fundos bancários/electrónicos para pagamento ao fornecedor ${entidade}`
        );
      }
    }
  } else {
    const categoria = dados.categoria || 'Servicos';

    if (estado === 'Pendente' || estado === 'Parcial') {
      pushLinha(
        '4.1.1',
        `4.1.1 — Clientes C/C (${entidade})`,
        'DEBITO',
        totalGeral,
        `Reconhecimento do direito de crédito sobre o cliente ${entidade}`
      );
    } else {
      if (metodo === 'Caixa') {
        pushLinha(
          '1.1',
          '1.1 — Caixa Geral (Numerário)',
          'DEBITO',
          totalGeral,
          `Entrada de numerário proveniente da venda ${documentoRef}`
        );
      } else {
        pushLinha(
          '1.2.1',
          '1.2.1 — Bancos e Carteiras Móveis (Millennium BIM/BCI/M-Pesa/e-Mola)',
          'DEBITO',
          totalGeral,
          `Recebimento bancário/electrónico da venda efectuada ao cliente ${entidade}`
        );
      }
    }

    let contaVendaCodigo = '7.1.1';
    let contaVendaNome = '7.1.1 — Vendas de Mercadorias e Produtos';
    if (categoria === 'Servicos') {
      contaVendaCodigo = '7.2';
      contaVendaNome = '7.2 — Prestações de Serviços (Rendimentos Operacionais)';
    } else if (categoria === 'Outros') {
      contaVendaCodigo = '7.6';
      contaVendaNome = '7.6 — Outros Rendimentos e Ganhos Operacionais';
    }

    pushLinha(
      contaVendaCodigo,
      contaVendaNome,
      'CREDITO',
      valorBase,
      `Reconhecimento do rendimento ilíquido de ${descricao}`
    );

    if (valorIvaCalculado > 0) {
      pushLinha(
        '4.4.3.3',
        `4.4.3.3 — Estado: IVA Liquidado (${taxaIva}%)`,
        'CREDITO',
        valorIvaCalculado,
        `Obrigação fiscal de repasse de IVA cobrado ao cliente para a AT`
      );
    }
  }

  // Cálculo e Verificação do Equilíbrio Fundamental (Partidas Dobradas)
  const totalDebito = round2(linhas.filter(l => l.tipo === 'DEBITO').reduce((a, b) => a + b.valor, 0));
  const totalCredito = round2(linhas.filter(l => l.tipo === 'CREDITO').reduce((a, b) => a + b.valor, 0));
  const equilibrado = Math.abs(totalDebito - totalCredito) < 0.01;

  if (!equilibrado) {
    erros.push(`Desequilíbrio de Partidas Dobradas: Total Débitos (${totalDebito.toFixed(2)} MT) difere de Total Créditos (${totalCredito.toFixed(2)} MT).`);
  }

  const valido = erros.length === 0;

  return {
    valido,
    erros,
    alertas,
    totalDebito,
    totalCredito,
    equilibrado,
    linhas,
    resumoLancamento: {
      tipoOperacao: tipo === 'compra' ? 'COMPRA' : 'VENDA',
      documentoRef,
      entidade,
      nuit,
      data,
      valorBase,
      valorIva: valorIvaCalculado,
      totalGeral
    }
  };
}

/**
 * CÓDIGO DE CONTAS OFICIAL PGC-NIRF DE MOÇAMBIQUE
 * Decreto n.º 70/2009, de 22 de Dezembro (Sistema de Contabilidade para o Sector Empresarial em Moçambique - SCE)
 */
export const PLANO_CONTAS_PGC_MOZAMBIQUE: PgcConta[] = [
  // ==========================================
  // CLASSE 1 — MEIOS FINANCEIROS
  // ==========================================
  {
    codigo: '1.1',
    nome: 'CAIXA',
    classe: 1,
    classeNome: 'Classe 1 — Meios Financeiros',
    natureza: 'Devedora',
    tipo: 'Disponibilidades',
    descricao: 'Numerário em poder da empresa, notas e moedas nacionais (Meticais) e divisas estrangeiras.',
    regrasLancamento: 'Debita-se pelas entradas em dinheiro (recebimentos, vendas a dinheiro). Credita-se pelos pagamentos efectuados em numerário.'
  },
  {
    codigo: '1.2',
    nome: 'BANCOS',
    classe: 1,
    classeNome: 'Classe 1 — Meios Financeiros',
    natureza: 'Devedora',
    tipo: 'Disponibilidades',
    descricao: 'Contas bancárias à ordem, com pré-aviso e a prazo mantidas no sistema financeiro moçambicano.',
    regrasLancamento: 'Debita-se pelos depósitos, transferências e cobranças recebidas. Credita-se por cheques emitidos, transferências e despesas bancárias.'
  },
  {
    codigo: '1.2.1',
    nome: 'Depósitos à ordem (Millennium BIM / BCI / Standard Bank / Carteiras Móveis)',
    classe: 1,
    classeNome: 'Classe 1 — Meios Financeiros',
    natureza: 'Devedora',
    tipo: 'Disponibilidades',
    descricao: 'Depósitos à ordem imediatamente disponíveis em bancos comerciais e carteiras móveis (M-Pesa / e-Mola / mKesh).',
    regrasLancamento: 'Débito: Recebimentos de clientes e vendas via banco. Crédito: Pagamentos a fornecedores, ordenados e guias fiscais.'
  },
  {
    codigo: '1.2.2',
    nome: 'Depósitos com pré-aviso',
    classe: 1,
    classeNome: 'Classe 1 — Meios Financeiros',
    natureza: 'Devedora',
    tipo: 'Disponibilidades',
    descricao: 'Depósitos bancários sujeitos a aviso prévio para mobilização.',
    regrasLancamento: 'Débito: Transferências de contas à ordem. Crédito: Mobilização de fundos.'
  },
  {
    codigo: '1.2.3',
    nome: 'Depósitos a prazo',
    classe: 1,
    classeNome: 'Classe 1 — Meios Financeiros',
    natureza: 'Devedora',
    tipo: 'Disponibilidades',
    descricao: 'Aplicações financeiras a prazo fixo geradoras de juros.',
    regrasLancamento: 'Débito: Aplicação do capital. Crédito: Resgate na maturidade.'
  },
  {
    codigo: '1.3',
    nome: 'OUTROS INSTRUMENTOS FINANCEIROS',
    classe: 1,
    classeNome: 'Classe 1 — Meios Financeiros',
    natureza: 'Devedora',
    tipo: 'Disponibilidades',
    descricao: 'Derivados, activos detidos para negociação e outros instrumentos ao justo valor.',
    regrasLancamento: 'Débito: Aquisição ou revalorização favorável. Crédito: Alienação ou perda de valor.'
  },

  // ==========================================
  // CLASSE 2 — INVENTÁRIOS E ACTIVOS BIOLÓGICOS
  // ==========================================
  {
    codigo: '2.1',
    nome: 'COMPRAS',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Aquisições de mercadorias, matérias-primas e materiais destinados ao consumo ou revenda.',
    regrasLancamento: 'Debita-se pelo custo de aquisição (valor base sem IVA dedutível). Credita-se por devoluções ou transferência para inventários.'
  },
  {
    codigo: '2.1.1',
    nome: 'Mercadorias',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Compras de bens destinados a venda directa sem transformação.',
    regrasLancamento: 'Débito: Facturas de fornecedores de mercadorias. Crédito: Transferência para conta 2.2 Mercadorias.'
  },
  {
    codigo: '2.1.2',
    nome: 'Matérias-primas, auxiliares e materiais',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Compras de matérias subsidiárias, combustíveis, lubrificantes e materiais de consumo.',
    regrasLancamento: 'Débito: Facturas de compras de materiais industriais ou de construção.'
  },
  {
    codigo: '2.1.7',
    nome: 'Devoluções de compras',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Devolução de compras de bens aos fornecedores.',
    regrasLancamento: 'Crédito: Notas de crédito recebidas dos fornecedores.'
  },
  {
    codigo: '2.1.8',
    nome: 'Descontos e abatimentos em compras',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Descontos comerciais obtidos nas facturas dos fornecedores.',
    regrasLancamento: 'Crédito: Valor dos descontos comerciais obtidos fora da factura inicial.'
  },
  {
    codigo: '2.2',
    nome: 'MERCADORIAS',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Existências físicas de mercadorias em armazém ou em trânsito.',
    regrasLancamento: 'Debita-se pela entrada em armazém. Credita-se pela saída para venda (CMVMC - 6.1).'
  },
  {
    codigo: '2.2.3',
    nome: 'Mercadorias em armazém',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Produtos armazenados disponíveis para comercialização imediata.',
    regrasLancamento: 'Débito: Existências de fecho / entradas. Crédito: Custo dos inventários vendidos.'
  },
  {
    codigo: '2.3',
    nome: 'PRODUTOS ACABADOS E INTERMÉDIOS',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Bens resultantes da actividade produtiva da empresa prontos para venda.',
    regrasLancamento: 'Débito: Produção acabada ao custo de fabrico. Crédito: Saída por venda.'
  },
  {
    codigo: '2.6',
    nome: 'MATÉRIAS-PRIMAS, AUXILIARES E MATERIAIS',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Matérias-primas, combustíveis, embalagens e peças em armazém.',
    regrasLancamento: 'Débito: Entrada de materiais em armazém. Crédito: Consumo na produção/obras.'
  },
  {
    codigo: '2.7',
    nome: 'ACTIVOS BIOLÓGICOS',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Animais e plantas vivos (de produção ou consumíveis) para actividade agrícola/pecuária.',
    regrasLancamento: 'Débito: Nascimento ou aquisição de animais/plantas. Crédito: Abate ou venda.'
  },
  {
    codigo: '2.10',
    nome: 'ADIANTAMENTOS POR CONTA DE COMPRAS',
    classe: 2,
    classeNome: 'Classe 2 — Inventários e Activos Biológicos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Entregas efectuadas previamente a fornecedores por conta de compras futuras.',
    regrasLancamento: 'Débito: Adiantamento efectuado. Crédito: Anulação aquando da recepção da factura definitiva.'
  },

  // ==========================================
  // CLASSE 3 — INVESTIMENTOS DE CAPITAL
  // ==========================================
  {
    codigo: '3.1',
    nome: 'INVESTIMENTOS FINANCEIROS',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Participações de capital em subsidiárias, associadas e títulos de longo prazo.',
    regrasLancamento: 'Débito: Subscrição ou compra de quotas/acções. Crédito: Venda da participação.'
  },
  {
    codigo: '3.2',
    nome: 'ACTIVOS TANGÍVEIS',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Bens corpóreos imobilizados de uso duradouro destinados à actividade operacional.',
    regrasLancamento: 'Debita-se pelo custo de aquisição ou construção. Credita-se por abate ou alienação.'
  },
  {
    codigo: '3.2.1',
    nome: 'Construções (Edifícios industriais, administrativos e comerciais)',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Imóveis, edifícios e instalações fabris/administrativas de propriedade da empresa.',
    regrasLancamento: 'Débito: Aquisição ou conclusão de obras de construção.'
  },
  {
    codigo: '3.2.2',
    nome: 'Equipamento básico',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Máquinas, geradores e instalações técnicas fabris ou de obras.',
    regrasLancamento: 'Débito: Aquisição de maquinaria pesada e equipamentos industriais.'
  },
  {
    codigo: '3.2.3',
    nome: 'Mobiliário e equipamento administrativo social',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Móveis de escritório, secretárias, cadeiras e aparelhos de ar condicionado.',
    regrasLancamento: 'Débito: Facturas de mobiliário corporativo.'
  },
  {
    codigo: '3.2.4',
    nome: 'Equipamento de transporte',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Viaturas ligeiras de passageiros, camiões de carga, carrinhas e tractores.',
    regrasLancamento: 'Débito: Compra de veículos automóveis corporativos.'
  },
  {
    codigo: '3.2.6',
    nome: 'Ferramentas e utensílios',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Ferramentas de oficina e aparelhos de precisão de longa duração.',
    regrasLancamento: 'Débito: Aquisição de equipamentos manuais e ferramentas mecânicas.'
  },
  {
    codigo: '3.3',
    nome: 'ACTIVOS INTANGÍVEIS',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Bens incorpóreos tais como marcas, patentes, software e direitos de exploração.',
    regrasLancamento: 'Débito: Aquisição de programas de computador (ERP), licenças e patentes.'
  },
  {
    codigo: '3.3.5',
    nome: 'Programas de computador (Software ERP)',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Sistemas informáticos de gestão, software de contabilidade e licenças corporativas.',
    regrasLancamento: 'Débito: Licenciamento do software ClickPay ERP Cloud.'
  },
  {
    codigo: '3.8',
    nome: 'AMORTIZAÇÕES ACUMULADAS',
    classe: 3,
    classeNome: 'Classe 3 — Investimentos de capital',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Depreciações e amortizações acumuladas dos activos tangíveis e intangíveis.',
    regrasLancamento: 'Credita-se pela quota anual de amortização. Debita-se pelo abate do bem.'
  },

  // ==========================================
  // CLASSE 4 — CONTAS A RECEBER, CONTAS A PAGAR, ACRÉSCIMOS E DIFERIMENTOS
  // ==========================================
  {
    codigo: '4.1',
    nome: 'CLIENTES',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Direitos de crédito sobre clientes resultantes da venda de bens ou prestação de serviços.',
    regrasLancamento: 'Debita-se pelas facturas emitidas. Credita-se pelos recebimentos ou notas de crédito.'
  },
  {
    codigo: '4.1.1',
    nome: 'Clientes c/c (Conta Corrente)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Saldos em aberto facturados a clientes pendentes de pagamento.',
    regrasLancamento: 'Débito: Emissão da Factura com IVA. Crédito: Liquidação por transferência bancária ou M-Pesa.'
  },
  {
    codigo: '4.1.9',
    nome: 'Adiantamentos de clientes',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Valores recebidos antecipadamente de clientes por conta de serviços ou mercadorias futuras.',
    regrasLancamento: 'Crédito: Recebimento do sinal do cliente. Débito: Emissão da factura definitiva.'
  },
  {
    codigo: '4.2',
    nome: 'FORNECEDORES',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Dívidas e obrigações a pagar a fornecedores por compras e serviços prestados.',
    regrasLancamento: 'Credita-se pelas facturas recebidas. Debita-se pelos pagamentos efectuados.'
  },
  {
    codigo: '4.2.1',
    nome: 'Fornecedores c/c (Conta Corrente)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Saldos credores a favor de fornecedores por facturas comerciais pendentes de liquidação.',
    regrasLancamento: 'Crédito: Entrada da factura do fornecedor com IVA. Débito: Pagamento por banco ou numerário.'
  },
  {
    codigo: '4.2.9',
    nome: 'Adiantamentos a fornecedores',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Adiantamentos financeiros concedidos a fornecedores.',
    regrasLancamento: 'Débito: Transferência de sinal. Crédito: Liquidação na factura do fornecedor.'
  },
  {
    codigo: '4.3',
    nome: 'EMPRÉSTIMOS OBTIDOS',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Financiamentos bancários, descobertos e empréstimos obtidos.',
    regrasLancamento: 'Crédito: Concessão do empréstimo bancário. Débito: Amortização do capital.'
  },
  {
    codigo: '4.3.1',
    nome: 'Empréstimos bancários (Curto / Médio e Longo Prazo)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Créditos concedidos por bancos comerciais em Moçambique.',
    regrasLancamento: 'Crédito: Entrada do capital no banco. Débito: Pagamento de prestações.'
  },
  {
    codigo: '4.4',
    nome: 'ESTADO',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Mista',
    tipo: 'Patrimonial',
    descricao: 'Relações fiscais e obrigações tributárias com a Autoridade Tributária (AT) de Moçambique.',
    regrasLancamento: 'Sintetiza subcontas de IRPC, IRPS, IVA, INSS e impostos autárquicos.'
  },
  {
    codigo: '4.4.1',
    nome: 'Imposto sobre o rendimento (IRPC - 32%)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Apuramento do Imposto sobre o Rendimento de Pessoas Colectivas (Decreto 34/2013).',
    regrasLancamento: 'Crédito: Estimativa do IRPC do período. Débito: Pagamentos por conta e liquidação anual.'
  },
  {
    codigo: '4.4.1.1',
    nome: 'Estimativa de imposto (IRPC)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Apuramento da estimativa de imposto a pagar ao Estado sobre os lucros tributáveis.',
    regrasLancamento: 'Crédito: Apuramento em contrapartida da conta 8.5 Imposto sobre o Rendimento.'
  },
  {
    codigo: '4.4.2',
    nome: 'Impostos retidos na fonte (IRPS / IRPC)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Retenções na fonte efectuadas na folha salarial ou a prestadores de serviços.',
    regrasLancamento: 'Credita-se pela retenção no pagamento. Debita-se pela entrega da Guia M/19 na AT.'
  },
  {
    codigo: '4.4.2.1',
    nome: 'Rendimentos do trabalho dependente (IRPS Trabalho - Lei 13/2023)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'IRPS retido na fonte aos trabalhadores na folha mensal de salários a entregar à AT até ao dia 20.',
    regrasLancamento: 'Crédito: Retenção no processamento do mapa de salários. Débito: Liquidação da Guia M/19 no banco.'
  },
  {
    codigo: '4.4.2.2',
    nome: 'Rendimentos profissionais (Retenções a consultores / terceiros)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Retenção na fonte a trabalhadores independentes e prestadores de serviços sem factura formal.',
    regrasLancamento: 'Crédito: Retenção no pagamento de honorários. Débito: Pagamento na repartição de finanças.'
  },
  {
    codigo: '4.4.3',
    nome: 'Imposto sobre o valor acrescentado (IVA 16%)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Mista',
    tipo: 'Patrimonial',
    descricao: 'Operações de IVA suportado, dedutível, liquidado e apuramento mensal (Declaração Modelo A).',
    regrasLancamento: 'Registo de débitos (suportado/dedutível) e créditos (liquidado) do imposto.'
  },
  {
    codigo: '4.4.3.1',
    nome: 'IVA suportado em compras',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'IVA de 16% pago aos fornecedores nas compras de bens e serviços.',
    regrasLancamento: 'Débito: Destaque do IVA em facturas de fornecedores com NUIT.'
  },
  {
    codigo: '4.4.3.2',
    nome: 'IVA dedutível',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Parcela de IVA suportado legalmente passível de dedução na declaração Modelo A.',
    regrasLancamento: 'Débito: IVA dedutível do mês.'
  },
  {
    codigo: '4.4.3.3',
    nome: 'IVA liquidado em vendas e serviços',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'IVA de 16% cobrado aos clientes nas facturas de vendas e serviços.',
    regrasLancamento: 'Crédito: IVA facturado nas vendas e serviços.'
  },
  {
    codigo: '4.4.3.4',
    nome: 'IVA a pagar',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Saldo credor a entregar ao Estado quando o IVA Liquidado é superior ao IVA Dedutível.',
    regrasLancamento: 'Crédito: Transferência de apuramento mensal de IVA. Débito: Pagamento da guia na AT.'
  },
  {
    codigo: '4.4.3.5',
    nome: 'IVA a recuperar / transportar',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Crédito do contribuinte a transportar para o mês seguinte quando o IVA Dedutível excede o IVA Liquidado.',
    regrasLancamento: 'Débito: Saldo de IVA a recuperar do mês.'
  },
  {
    codigo: '4.4.9',
    nome: 'Outros impostos (INSS / ISPC / Autárquicos)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Obrigações de Segurança Social (INSS), ISPC (3%) e taxas municipais.',
    regrasLancamento: 'Credita-se pelo valor devido. Debita-se pelo pagamento da guia.'
  },
  {
    codigo: '4.4.9.1',
    nome: 'INSS - Instituto Nacional de Segurança Social (3% Trabalhador + 4% Empresa = 7%)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Contribuições obrigatórias de Segurança Social apuradas no mapa mensal SISSMO a pagar até ao dia 10 do mês seguinte (Decreto nº 51/2017).',
    regrasLancamento: 'Crédito: Lançamento da folha salarial (3% retido + 4% encargo patronal). Débito: Pagamento da guia SISSMO.'
  },
  {
    codigo: '4.5',
    nome: 'OUTROS DEVEDORES E CREDORES',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Mista',
    tipo: 'Patrimonial',
    descricao: 'Contas com o pessoal, órgãos sociais, sócios e devedores/credores diversos.',
    regrasLancamento: 'Agrupa adiantamentos e salários a pagar ao pessoal e transacções com sócios.'
  },
  {
    codigo: '4.5.2',
    nome: 'Pessoal',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Obrigações salariais e adiantamentos com o quadro de pessoal da empresa.',
    regrasLancamento: 'Subcontas para remunerações líquidas a pagar e adiantamentos concedidos.'
  },
  {
    codigo: '4.5.2.1',
    nome: 'Remunerações a pagar aos trabalhadores (Salários Líquidos)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Montante líquido que a empresa deve aos trabalhadores após deduções legais de IRPS e INSS.',
    regrasLancamento: 'Crédito: Processamento mensal da folha de vencimentos. Débito: Transferência dos salários no banco.'
  },
  {
    codigo: '4.5.2.2',
    nome: 'Adiantamentos ao pessoal (Vales de Salário)',
    classe: 4,
    classeNome: 'Classe 4 — Contas a receber, contas a pagar, acréscimos e diferimentos',
    natureza: 'Devedora',
    tipo: 'Patrimonial',
    descricao: 'Vales e adiantamentos de salário concedidos aos trabalhadores antes da data habitual de pagamento.',
    regrasLancamento: 'Débito: Concessão do vale via M-Pesa ou banco. Crédito: Desconto efectuado no fecho do mês.'
  },

  // ==========================================
  // CLASSE 5 — CAPITAL PRÓPRIO E RESERVAS
  // ==========================================
  {
    codigo: '5.1',
    nome: 'CAPITAL',
    classe: 5,
    classeNome: 'Classe 5 — Capital próprio e reservas',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Capital social subscrito e realizado pelos sócios constante do Boletim da República (BR).',
    regrasLancamento: 'Credita-se pela constituição da sociedade ou aumento de capital registado.'
  },
  {
    codigo: '5.4',
    nome: 'RESERVAS',
    classe: 5,
    classeNome: 'Classe 5 — Capital próprio e reservas',
    natureza: 'Credora',
    tipo: 'Patrimonial',
    descricao: 'Reservas legais, estatutárias e livres constituídas por lucros retidos.',
    regrasLancamento: 'Crédito: Aplicação de lucros de exercícios anteriores.'
  },
  {
    codigo: '5.5',
    nome: 'RESULTADOS TRANSITADOS',
    classe: 5,
    classeNome: 'Classe 5 — Capital próprio e reservas',
    natureza: 'Mista',
    tipo: 'Patrimonial',
    descricao: 'Lucros ou prejuízos acumulados de exercícios anteriores pendentes de aplicação.',
    regrasLancamento: 'Crédito: Lucros de anos anteriores. Débito: Prejuízos ou distribuição de dividendos.'
  },
  {
    codigo: '5.9',
    nome: 'RESULTADO LÍQUIDO DO PERÍODO',
    classe: 5,
    classeNome: 'Classe 5 — Capital próprio e reservas',
    natureza: 'Mista',
    tipo: 'Patrimonial',
    descricao: 'Resultado apurado no exercício corrente (Lucro Líquido ou Prejuízo).',
    regrasLancamento: 'Saldo final resultante da transferência do saldo da conta 8.8.'
  },

  // ==========================================
  // CLASSE 6 — GASTOS E PERDAS
  // ==========================================
  {
    codigo: '6.1',
    nome: 'CUSTO DOS INVENTÁRIOS',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Custo das mercadorias vendidas e das matérias-primas e materiais consumidos na actividade.',
    regrasLancamento: 'Debita-se pelo valor das saídas de existências para venda ou consumo produtivo.'
  },
  {
    codigo: '6.1.1',
    nome: 'Custo dos inventários vendidos ou consumidos (CMVMC)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Custo directo das mercadorias e matérias que originaram os rendimentos do período.',
    regrasLancamento: 'Débito: Saída de armazém ao custo histórico de aquisição.'
  },
  {
    codigo: '6.1.1.2',
    nome: 'De mercadorias',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Custo de aquisição de mercadorias revendidas aos clientes.',
    regrasLancamento: 'Débito: Registo do Custo dos Inventários Vendidos.'
  },
  {
    codigo: '6.2',
    nome: 'GASTOS COM O PESSOAL',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Remunerações ilíquidas dos órgãos sociais e trabalhadores, encargos sobre remunerações (INSS) e seguros.',
    regrasLancamento: 'Debita-se mensalmente pelo valor ilíquido da folha salarial e encargos da empresa.'
  },
  {
    codigo: '6.2.1',
    nome: 'Remunerações dos órgãos sociais',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Remunerações dos administradores e gerentes da sociedade.',
    regrasLancamento: 'Débito pelo valor ilíquido das remunerações dos gerentes.'
  },
  {
    codigo: '6.2.2',
    nome: 'Remunerações dos trabalhadores (Salários Ilíquidos)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Vencimentos base, horas extraordinárias, subsídios e prémios ilíquidos dos trabalhadores.',
    regrasLancamento: 'Débito: Total dos salários ilíquidos na folha de processamento mensal.'
  },
  {
    codigo: '6.2.3',
    nome: 'Encargos sobre remunerações (INSS Patronal 4%)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Contribuição obrigatória de 4% a cargo da entidade patronal para o INSS.',
    regrasLancamento: 'Débito: 4% sobre a massa salarial ilíquida contra crédito em 4.4.9.1 INSS.'
  },
  {
    codigo: '6.2.7',
    nome: 'Seguros de acidentes no trabalho e doenças profissionais (SISSMO)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Prémio do seguro de acidentes de trabalho obrigatório por lei em Moçambique.',
    regrasLancamento: 'Débito: Facturas de seguradoras da apólice de acidentes de trabalho.'
  },
  {
    codigo: '6.3',
    nome: 'FORNECIMENTOS E SERVIÇOS DE TERCEIROS (FST)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    nivel: 'Integradora',
    descricao: 'Gastos operacionais com água, electricidade, combustíveis, rendas, comunicações e honorários.',
    regrasLancamento: 'Debita-se pelo valor base (sem IVA) das facturas de serviços consumidos.'
  },
  {
    codigo: '6.3.2',
    nome: 'Fornecimentos e Serviços Externos (Serviços & Despesas Gerais)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    nivel: 'Movimento',
    descricao: 'Subcontratos, serviços especializados, manutenção e despesas operacionais correntes de terceiros.',
    regrasLancamento: 'Débito: Facturas de prestação de serviços técnicos, manutenção e outros serviços externos.'
  },
  {
    codigo: '6.3.2.1.1',
    nome: 'Água (FIPAG / Fornecedores Locais)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Consumos de água potável para uso nas instalações da empresa.',
    regrasLancamento: 'Débito: Facturas de água.'
  },
  {
    codigo: '6.3.2.1.2',
    nome: 'Electricidade (EDM Credelec / Contrato)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Energia eléctrica fornecida pela Electricidade de Moçambique (EDM).',
    regrasLancamento: 'Débito: Recibos Credelec ou facturas de energia eléctrica.'
  },
  {
    codigo: '6.3.2.1.3',
    nome: 'Combustíveis (Gasóleo / Gasolina / Lubrificantes)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Abastecimento de viaturas de serviço e geradores de emergência.',
    regrasLancamento: 'Débito: Talões e facturas de abastecimento de combustível.'
  },
  {
    codigo: '6.3.2.2.4',
    nome: 'Comunicações (Vodacom / Tmcel / Movitel / Fibra)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Serviços de internet de banda larga, rede móvel corporativa e comunicações.',
    regrasLancamento: 'Débito: Facturas de operadoras de telecomunicações.'
  },
  {
    codigo: '6.3.2.2.5',
    nome: 'Honorários (Contabilidade, Advocacia e Auditoria)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Serviços profissionais prestados por contabilistas certificados OCAM, advogados e auditores.',
    regrasLancamento: 'Débito: Facturas de honorários profissionais de terceiros.'
  },
  {
    codigo: '6.3.2.3.2',
    nome: 'Rendas e alugueres (Instalações corporativas e equipamentos)',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Arrendamento mensal do imóvel das instalações administrativas ou industriais.',
    regrasLancamento: 'Débito: Recibos/facturas de renda do imóvel corporativo.'
  },
  {
    codigo: '6.5',
    nome: 'AMORTIZAÇÕES DO PERÍODO',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Depreciação e amortização anual de activos tangíveis e intangíveis.',
    regrasLancamento: 'Débito: Quota de amortização do exercício (Decreto 28/2014).'
  },
  {
    codigo: '6.8',
    nome: 'OUTROS GASTOS E PERDAS OPERACIONAIS',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Impostos autárquicos, imposto de selo, taxas aduaneiras e donativos.',
    regrasLancamento: 'Débito: Guias de impostos autárquicos e gastos operacionais diversos.'
  },
  {
    codigo: '6.9',
    nome: 'GASTOS E PERDAS FINANCEIROS',
    classe: 6,
    classeNome: 'Classe 6 — Gastos e perdas',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Juros de empréstimos, comissões bancárias e diferenças de câmbio desfavoráveis.',
    regrasLancamento: 'Débito: Comissões bancárias de conta e juros suportados.'
  },

  // ==========================================
  // CLASSE 7 — RENDIMENTOS E GANHOS
  // ==========================================
  {
    codigo: '7.1',
    nome: 'VENDAS',
    classe: 7,
    classeNome: 'Classe 7 — Rendimentos e ganhos',
    natureza: 'Credora',
    tipo: 'Resultados',
    descricao: 'Rendimento proveniente da venda de mercadorias e produtos acabados no mercado.',
    regrasLancamento: 'Credita-se pelo valor base (sem IVA) das facturas emitidas aos clientes.'
  },
  {
    codigo: '7.1.1',
    nome: 'Mercadorias',
    classe: 7,
    classeNome: 'Classe 7 — Rendimentos e ganhos',
    natureza: 'Credora',
    tipo: 'Resultados',
    descricao: 'Facturação de vendas de mercadorias no mercado nacional.',
    regrasLancamento: 'Crédito: Preço de venda base das facturas emitidas.'
  },
  {
    codigo: '7.2',
    nome: 'PRESTAÇÕES DE SERVIÇOS',
    classe: 7,
    classeNome: 'Classe 7 — Rendimentos e ganhos',
    natureza: 'Credora',
    tipo: 'Resultados',
    descricao: 'Rendimento gerado pela prestação de serviços, empreitadas e consultorias técnicas.',
    regrasLancamento: 'Credita-se pelo valor base facturado pelas prestações de serviços.'
  },
  {
    codigo: '7.6',
    nome: 'OUTROS RENDIMENTOS E GANHOS OPERACIONAIS',
    classe: 7,
    classeNome: 'Classe 7 — Rendimentos e ganhos',
    natureza: 'Credora',
    tipo: 'Resultados',
    descricao: 'Subsídios à exploração, ganhos em inventários e rendimentos suplementares.',
    regrasLancamento: 'Crédito: Recebimento de subsídios ou rendimentos diversos.'
  },
  {
    codigo: '7.8',
    nome: 'RENDIMENTOS E GANHOS FINANCEIROS',
    classe: 7,
    classeNome: 'Classe 7 — Rendimentos e ganhos',
    natureza: 'Credora',
    tipo: 'Resultados',
    descricao: 'Juros de depósitos bancários, diferenças de câmbio favoráveis e descontos obtidos.',
    regrasLancamento: 'Crédito: Juros creditados na conta bancária pela instituição financeira.'
  },

  // ==========================================
  // CLASSE 8 — RESULTADOS
  // ==========================================
  {
    codigo: '8.1',
    nome: 'RESULTADOS OPERACIONAIS',
    classe: 8,
    classeNome: 'Classe 8 — Resultados',
    natureza: 'Mista',
    tipo: 'Resultados',
    descricao: 'Diferença entre Rendimentos Operacionais (Classe 7) e Gastos Operacionais (Classe 6).',
    regrasLancamento: 'Apuramento do resultado operacional bruto do exercício.'
  },
  {
    codigo: '8.2',
    nome: 'RESULTADOS FINANCEIROS',
    classe: 8,
    classeNome: 'Classe 8 — Resultados',
    natureza: 'Mista',
    tipo: 'Resultados',
    descricao: 'Resultado apurado entre rendimentos financeiros (7.8) e gastos financeiros (6.9).',
    regrasLancamento: 'Apuramento do saldo financeiro.'
  },
  {
    codigo: '8.3',
    nome: 'RESULTADOS CORRENTES',
    classe: 8,
    classeNome: 'Classe 8 — Resultados',
    natureza: 'Mista',
    tipo: 'Resultados',
    descricao: 'Resultado das actividades correntes antes de impostos (Resultado Antes de Impostos / RAI).',
    regrasLancamento: 'Soma dos resultados operacionais e financeiros.'
  },
  {
    codigo: '8.5',
    nome: 'IMPOSTO SOBRE O RENDIMENTO (IRPC 32%)',
    classe: 8,
    classeNome: 'Classe 8 — Resultados',
    natureza: 'Devedora',
    tipo: 'Resultados',
    descricao: 'Montante do imposto sobre o rendimento (IRPC) apurado sobre o lucro tributável.',
    regrasLancamento: 'Débito: Estimativa do imposto contra crédito na conta 4.4.1.1 Estimativa de Imposto.'
  },
  {
    codigo: '8.8',
    nome: 'RESULTADO LÍQUIDO DO PERÍODO',
    classe: 8,
    classeNome: 'Classe 8 — Resultados',
    natureza: 'Mista',
    tipo: 'Resultados',
    descricao: 'Resultado Líquido final do exercício após deduções do IRPC a transferir para o Capital Próprio (5.9).',
    regrasLancamento: 'Saldo final definitivo das operações da empresa no período.'
  }
];

export interface FolhaResumoPGC {
  salariosBrutosAjustados: number;
  inssTrabalhador: number;
  inssEmpresa: number;
  irpsRetido: number;
  salariosLiquidos: number;
}

const INTEGRADORA_CODES = new Set([
  '1.2', '2.1', '3.2', '3.3', '4.1', '4.2', '4.3',
  '4.4', '4.4.1', '4.4.2', '4.4.3', '4.4.9',
  '4.5', '4.5.2', '6.1', '6.1.1', '6.2', '6.3', '7.1'
]);

const APURAMENTO_CODES = new Set([
  '4.4.1', '4.4.1.1', '4.4.3.1', '4.4.3.4', '4.4.3.5',
  '5.9', '8.1', '8.2', '8.3', '8.5', '8.8'
]);

function calcularIrpsFallbackMoz(salarioBrutoAjustado: number, dependentes: number): number {
  const mat = Math.max(0, Number(salarioBrutoAjustado) || 0);
  if (mat <= 20249.99) return 0;

  let valorFixo = 0;
  let limiteMin = 20250.00;
  let taxa = 0.10;

  if (mat >= 144750.00) {
    valorFixo = 28375.00;
    limiteMin = 144750.00;
    taxa = 0.32;
  } else if (mat >= 60750.00) {
    valorFixo = 7375.00;
    limiteMin = 60750.00;
    taxa = 0.25;
  } else if (mat >= 32750.00) {
    valorFixo = 1775.00;
    limiteMin = 32750.00;
    taxa = 0.20;
  } else if (mat >= 22250.00) {
    valorFixo = 200.00;
    limiteMin = 22250.00;
    taxa = 0.15;
  }

  const deducoes = [0, 50, 75, 100, 150];
  const idx = Math.min(4, Math.max(0, Math.floor(Number(dependentes) || 0)));
  const raw = valorFixo + (mat - limiteMin) * taxa - deducoes[idx];
  return Math.max(0, Number(raw.toFixed(2)));
}

export function getPlanoContasComSaldos(
  compras: CompraItem[],
  vendas: VendaItem[],
  caixa: LivroCaixaItem[],
  funcionarios: Employee[],
  resumoFolha?: FolhaResumoPGC,
  opcoes?: { isRegimeIspc?: boolean; lancamentos?: LancamentoContabilItem[] }
): PgcContaComSaldo[] {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const activeVendas = vendas.filter(
    v =>
      v.estado !== 'Anulado' &&
      (v.estado as string) !== 'Cancelado' &&
      v.tipo_documento !== 'PF' &&
      v.tipo_documento !== 'GR' &&
      v.tipo_documento !== 'GT' &&
      v.tipo_documento !== 'RC'
  );
  const activeCompras = compras.filter(c => c.estado !== 'Cancelado');
  const vendaIds = new Set(activeVendas.map(v => v.id));
  const compraIds = new Set(activeCompras.map(c => c.id));

  // Acumuladores explícitos de Débito e Crédito por conta de Movimento (Partidas Dobradas puras)
  const mov: Record<string, { d: number; c: number }> = {};
  const addMov = (codigo: string, tipo: 'D' | 'C', valor: number) => {
    const v = round2(Math.abs(valor));
    if (v <= 0) return;
    if (!mov[codigo]) mov[codigo] = { d: 0, c: 0 };
    if (tipo === 'D') mov[codigo].d = round2(mov[codigo].d + v);
    else mov[codigo].c = round2(mov[codigo].c + v);
  };

  // 1. Movimentos reais do Livro de Caixa (1.1 Caixa vs 1.2.1 Bancos/Carteiras)
  caixa.forEach(cx => {
    const contaCaixa = cx.metodo === 'Caixa' ? '1.1' : '1.2.1';
    const val = round2(cx.valor);
    if (val <= 0) return;

    if (cx.tipo === 'Entrada') {
      addMov(contaCaixa, 'D', val);
      if (cx.referencia_origem && vendaIds.has(cx.referencia_origem)) {
        addMov('4.1.1', 'C', val);
      } else if (cx.referencia_origem && compraIds.has(cx.referencia_origem)) {
        // Reembolso de Nota de Crédito recebida de fornecedor
        addMov('4.2.1', 'C', val);
      } else if (cx.categoria === 'Aporte_Capital') {
        addMov('5.1', 'C', val);
      } else {
        addMov('7.6', 'C', val);
      }
    } else {
      addMov(contaCaixa, 'C', val);
      if (cx.referencia_origem && compraIds.has(cx.referencia_origem)) {
        addMov('4.2.1', 'D', val);
      } else if (cx.referencia_origem && vendaIds.has(cx.referencia_origem)) {
        // Devolução a cliente por Nota de Crédito emitida
        addMov('4.1.1', 'D', val);
      } else if (cx.categoria === 'Salarios') {
        addMov('4.5.2.1', 'D', val);
      } else if (cx.categoria === 'INSS_IRPS') {
        const isIrps = (cx.descricao || '').toUpperCase().includes('IRPS');
        addMov(isIrps ? '4.4.2.1' : '4.4.9.1', 'D', val);
      } else if (cx.categoria === 'Renda') {
        addMov('6.3.2.3.2', 'D', val);
      } else if ((cx.categoria as string) === 'Transporte') {
        addMov('6.3.2.1.3', 'D', val);
      } else {
        addMov('6.3.2', 'D', val);
      }
    }
  });

  // 2. Compras (incluindo Notas de Crédito e correspondência em Caixa caso legado)
  activeCompras.forEach(c => {
    const isNC = c.tipo_documento === 'NC';
    const base = round2(c.valor_base);
    const iva = round2(c.valor_iva);
    const total = round2(c.total_com_iva || (base + iva));

    let contaDestino = '6.3.2';
    if (c.categoria === 'Mercadorias') contaDestino = '2.1.1';
    else if (c.categoria === 'Insumos') contaDestino = '2.1.2';
    else if (c.categoria === 'Equipamentos' || (c.categoria as string) === 'Equipamento') contaDestino = '3.2.2';
    else if (c.categoria === 'Renda') contaDestino = '6.3.2.3.2';
    else if (c.categoria === 'Transporte') contaDestino = '6.3.2.1.3';
    else contaDestino = '6.3.2';

    if (!isNC) {
      addMov(contaDestino, 'D', base);
      addMov('4.4.3.2', 'D', iva);
      addMov('4.2.1', 'C', total);
    } else {
      addMov(contaDestino, 'C', base);
      addMov('4.4.3.2', 'C', iva);
      addMov('4.2.1', 'D', total);
    }

    // Transferência de Compras de Mercadorias/Insumos (2.1.1/2.1.2 -> 6.1.1.2 CMVMC) para manter DRE & Balanço integrados
    if (c.categoria === 'Mercadorias' || c.categoria === 'Insumos') {
      if (!isNC) {
        addMov('6.1.1.2', 'D', base);
        addMov(contaDestino, 'C', base);
      } else {
        addMov('6.1.1.2', 'C', base);
        addMov(contaDestino, 'D', base);
      }
    }

    // Fallback de tesouraria se documento Pago não possui lançamento vinculado no Livro de Caixa
    if (c.estado === 'Pago' && !caixa.some(cx => cx.referencia_origem === c.id)) {
      const contaMeio = c.metodo_pagamento === 'Caixa' ? '1.1' : '1.2.1';
      if (!isNC) {
        addMov('4.2.1', 'D', total);
        addMov(contaMeio, 'C', total);
      } else {
        addMov(contaMeio, 'D', total);
        addMov('4.2.1', 'C', total);
      }
    }
  });

  // 3. Vendas (excluindo Pró-Forma e Anuladas; inclui Notas de Crédito)
  activeVendas.forEach(v => {
    const isNC = v.tipo_documento === 'NC';
    const base = round2(v.valor_base);
    const iva = round2(v.valor_iva);
    const total = round2(v.total_com_iva || (base + iva));

    const contaReceita =
      v.categoria === 'Produtos'
        ? '7.1.1'
        : v.categoria === 'Outros'
        ? '7.6'
        : '7.2';

    if (!isNC) {
      addMov('4.1.1', 'D', total);
      addMov(contaReceita, 'C', base);
      addMov('4.4.3.3', 'C', iva);
    } else {
      addMov('4.1.1', 'C', total);
      addMov(contaReceita, 'D', base);
      addMov('4.4.3.3', 'D', iva);
    }

    // Fallback de tesouraria se documento Cobrado não possui lançamento vinculado no Livro de Caixa
    if (v.estado === 'Cobrado' && !caixa.some(cx => cx.referencia_origem === v.id)) {
      const contaMeio = v.metodo_recebimento === 'Caixa' ? '1.1' : '1.2.1';
      if (!isNC) {
        addMov(contaMeio, 'D', total);
        addMov('4.1.1', 'C', total);
      } else {
        addMov('4.1.1', 'D', total);
        addMov(contaMeio, 'C', total);
      }
    }
  });

  // 4. Folha Salarial (usa resumoFolha exacto ou calcula com tabela oficial Moçambique)
  let salariosBrutos = resumoFolha?.salariosBrutosAjustados ?? 0;
  let inssTrab = resumoFolha?.inssTrabalhador ?? 0;
  let inssEmp = resumoFolha?.inssEmpresa ?? 0;
  let irpsTotal = resumoFolha?.irpsRetido ?? 0;
  let salariosLiq = resumoFolha?.salariosLiquidos ?? 0;

  if (!resumoFolha) {
    funcionarios.forEach(emp => {
      const faltasInj = (emp.faltas_historico || [])
        .filter(f => !f.remunerada || f.tipo === 'Injustificada')
        .reduce((s, f) => s + (Number(f.dias) || 0), 0);
      const base = Number(emp.salario_base) || 0;
      const descFaltas = round2((base / 30) * faltasInj);
      const brutoAdj = round2(Math.max(0, base - descFaltas));
      const tInss = round2(brutoAdj * 0.03);
      const eInss = round2(brutoAdj * 0.04);
      const irps = calcularIrpsFallbackMoz(brutoAdj, emp.numero_dependentes || 0);
      const liq = round2(Math.max(0, brutoAdj - tInss - irps));

      salariosBrutos = round2(salariosBrutos + brutoAdj);
      inssTrab = round2(inssTrab + tInss);
      inssEmp = round2(inssEmp + eInss);
      irpsTotal = round2(irpsTotal + irps);
      salariosLiq = round2(salariosLiq + liq);
    });
  }

  addMov('6.2.2', 'D', salariosBrutos);
  addMov('6.2.3', 'D', inssEmp);
  addMov('4.4.2.1', 'C', irpsTotal);
  addMov('4.4.9.1', 'C', round2(inssTrab + inssEmp));
  addMov('4.5.2.1', 'C', salariosLiq);

  // 5. Lançamentos Contabilísticos do Diário Geral (Abertura, Amortizações, Ajustes, Fecho)
  const lancamentos = Array.isArray(opcoes?.lancamentos) ? opcoes.lancamentos : [];
  lancamentos.forEach(lanc => {
    if (!lanc || !Array.isArray(lanc.linhas)) return;
    lanc.linhas.forEach(lin => {
      if (!lin.conta_codigo || !lin.valor) return;
      addMov(lin.conta_codigo, lin.tipo === 'DEBITO' ? 'D' : 'C', lin.valor);
    });
  });

  const getMov = (codigo: string) => mov[codigo] || { d: 0, c: 0 };
  const sumCodes = (codes: string[]) => {
    let d = 0;
    let c = 0;
    codes.forEach(cd => {
      const m = getMov(cd);
      d += m.d;
      c += m.c;
    });
    return { d: round2(d), c: round2(c) };
  };

  // Totais para apuramento fiscal & fecho de resultados (Classe 8)
  const mIvaDed = getMov('4.4.3.2');
  const mIvaLiq = getMov('4.4.3.3');
  const saldoIvaDedutivel = round2(mIvaDed.d - mIvaDed.c);
  const saldoIvaLiquidado = round2(mIvaLiq.c - mIvaLiq.d);
  const netIvaAPagar = round2(saldoIvaLiquidado - saldoIvaDedutivel);

  const m711 = getMov('7.1.1');
  const m72 = getMov('7.2');
  const m76 = getMov('7.6');
  const m78 = getMov('7.8');
  const rendimentosOperacionais = round2((m711.c - m711.d) + (m72.c - m72.d) + (m76.c - m76.d));
  const rendimentosFinanceiros = round2(m78.c - m78.d);

  const m6112 = getMov('6.1.1.2');
  const m62 = sumCodes(['6.2.1', '6.2.2', '6.2.3', '6.2.7']);
  const m63 = sumCodes(['6.3.2', '6.3.2.1.1', '6.3.2.1.2', '6.3.2.1.3', '6.3.2.2.4', '6.3.2.2.5', '6.3.2.3.2']);
  const m65 = getMov('6.5');
  const m68 = getMov('6.8');
  const m69 = getMov('6.9');
  const gastosOperacionais = round2(
    (m6112.d - m6112.c) +
    (m62.d - m62.c) +
    (m63.d - m63.c) +
    (m65.d - m65.c) +
    (m68.d - m68.c)
  );
  const gastosFinanceiros = round2(m69.d - m69.c);

  const resultadoOperacional = round2(rendimentosOperacionais - gastosOperacionais);
  const resultadoFinanceiro = round2(rendimentosFinanceiros - gastosFinanceiros);
  const resultadoCorrente = round2(resultadoOperacional + resultadoFinanceiro);
  const isIspc = Boolean(opcoes?.isRegimeIspc);
  const impostoEstimado = isIspc
    ? round2(Math.max(0, rendimentosOperacionais) * 0.03)
    : (resultadoCorrente > 0 ? round2(resultadoCorrente * 0.32) : 0);
  const resultadoLiquido = round2(resultadoCorrente - impostoEstimado);

  return PLANO_CONTAS_PGC_MOZAMBIQUE.map(conta => {
    const nivel: NivelContaPGC =
      conta.nivel ||
      (APURAMENTO_CODES.has(conta.codigo)
        ? 'Apuramento'
        : INTEGRADORA_CODES.has(conta.codigo)
        ? 'Integradora'
        : 'Movimento');

    let debito = 0;
    let credito = 0;

    switch (conta.codigo) {
      case '1.2': {
        const s = sumCodes(['1.2.1', '1.2.2', '1.2.3']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '2.1': {
        const s = sumCodes(['2.1.1', '2.1.2', '2.1.7', '2.1.8']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '3.2': {
        const s = sumCodes(['3.2.1', '3.2.2', '3.2.3', '3.2.4', '3.2.6']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '3.3': {
        const s = sumCodes(['3.3.5']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '4.1': {
        const s = sumCodes(['4.1.1', '4.1.9']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '4.2': {
        const s = sumCodes(['4.2.1', '4.2.9']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '4.3': {
        const s = sumCodes(['4.3.1']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '4.4': {
        const s = sumCodes(['4.4.2.1', '4.4.2.2', '4.4.3.2', '4.4.3.3', '4.4.9.1']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '4.4.1':
      case '4.4.1.1':
        credito = impostoEstimado;
        break;
      case '4.4.2': {
        const s = sumCodes(['4.4.2.1', '4.4.2.2']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '4.4.3': {
        const s = sumCodes(['4.4.3.2', '4.4.3.3']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '4.4.3.1':
        debito = mIvaDed.d;
        credito = mIvaDed.c;
        break;
      case '4.4.3.4':
        if (netIvaAPagar > 0) credito = netIvaAPagar;
        break;
      case '4.4.3.5':
        if (netIvaAPagar < 0) debito = Math.abs(netIvaAPagar);
        break;
      case '4.4.9': {
        const s = sumCodes(['4.4.9.1']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '4.5':
      case '4.5.2': {
        const s = sumCodes(['4.5.2.1', '4.5.2.2']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '5.9':
        if (resultadoLiquido >= 0) credito = resultadoLiquido;
        else debito = Math.abs(resultadoLiquido);
        break;
      case '6.1':
      case '6.1.1': {
        const s = sumCodes(['6.1.1.2']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '6.2': {
        const s = sumCodes(['6.2.1', '6.2.2', '6.2.3', '6.2.7']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '6.3':
        debito = m63.d;
        credito = m63.c;
        break;
      case '7.1': {
        const s = sumCodes(['7.1.1']);
        debito = s.d;
        credito = s.c;
        break;
      }
      case '8.1':
        if (resultadoOperacional >= 0) credito = resultadoOperacional;
        else debito = Math.abs(resultadoOperacional);
        break;
      case '8.2':
        if (resultadoFinanceiro >= 0) credito = resultadoFinanceiro;
        else debito = Math.abs(resultadoFinanceiro);
        break;
      case '8.3':
        if (resultadoCorrente >= 0) credito = resultadoCorrente;
        else debito = Math.abs(resultadoCorrente);
        break;
      case '8.5':
        debito = impostoEstimado;
        break;
      case '8.8':
        if (resultadoLiquido >= 0) credito = resultadoLiquido;
        else debito = Math.abs(resultadoLiquido);
        break;
      default: {
        const m = getMov(conta.codigo);
        debito = m.d;
        credito = m.c;
        break;
      }
    }

    const saldoDevedor = debito > credito ? round2(debito - credito) : 0;
    const saldoCredor = credito > debito ? round2(credito - debito) : 0;
    const saldoLiquido = conta.natureza === 'Devedora'
      ? round2(debito - credito)
      : round2(credito - debito);

    return {
      ...conta,
      nivel,
      debito: round2(debito),
      credito: round2(credito),
      saldoDevedor,
      saldoCredor,
      saldoLiquido
    };
  });
}

export function getResumoEquilibrioPGC(contas: PgcContaComSaldo[]) {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const movimento = contas.filter(c => c.nivel === 'Movimento' && c.classe >= 1 && c.classe <= 7);
  const totalDebito = round2(movimento.reduce((s, c) => s + c.debito, 0));
  const totalCredito = round2(movimento.reduce((s, c) => s + c.credito, 0));
  const totalSaldoDevedor = round2(movimento.reduce((s, c) => s + c.saldoDevedor, 0));
  const totalSaldoCredor = round2(movimento.reduce((s, c) => s + c.saldoCredor, 0));
  const contasComMovimento = movimento.filter(c => c.debito > 0 || c.credito > 0).length;

  return {
    totalContas: contas.length,
    contasMovimento: movimento.length,
    contasComMovimento,
    totalDebito,
    totalCredito,
    totalSaldoDevedor,
    totalSaldoCredor,
    diferencaMovimento: round2(Math.abs(totalDebito - totalCredito)),
    diferencaSaldos: round2(Math.abs(totalSaldoDevedor - totalSaldoCredor)),
    equilibrado: Math.abs(totalDebito - totalCredito) < 0.05 && Math.abs(totalSaldoDevedor - totalSaldoCredor) < 0.05
  };
}

export function getContasMovimentoPGC(): PgcConta[] {
  return PLANO_CONTAS_PGC_MOZAMBIQUE.filter(c => {
    const nivel: NivelContaPGC =
      c.nivel ||
      (APURAMENTO_CODES.has(c.codigo)
        ? 'Apuramento'
        : INTEGRADORA_CODES.has(c.codigo)
        ? 'Integradora'
        : 'Movimento');
    return nivel === 'Movimento' && c.classe >= 1 && c.classe <= 7;
  });
}

export function validarLancamentoDiarioPGC(linhas: Array<{ conta_codigo: string; tipo: 'DEBITO' | 'CREDITO'; valor: number }>) {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const erros: string[] = [];
  if (!Array.isArray(linhas) || linhas.length < 2) {
    erros.push('Um lançamento contabilístico requer pelo menos duas linhas (uma a Débito e uma a Crédito).');
  }

  let totalDebito = 0;
  let totalCredito = 0;
  const movimentoSet = new Set(getContasMovimentoPGC().map(c => c.codigo));

  (linhas || []).forEach((l, idx) => {
    const val = round2(l.valor);
    if (!l.conta_codigo || !PLANO_CONTAS_PGC_MOZAMBIQUE.some(c => c.codigo === l.conta_codigo)) {
      erros.push(`Linha ${idx + 1}: Conta PGC "${l.conta_codigo || '—'}" não reconhecida.`);
    } else if (!movimentoSet.has(l.conta_codigo)) {
      erros.push(`Linha ${idx + 1}: A conta ${l.conta_codigo} é integradora/apuramento. Lance apenas em contas de Movimento.`);
    }
    if (val <= 0) {
      erros.push(`Linha ${idx + 1}: O valor deve ser superior a 0,00 MT.`);
    }
    if (l.tipo === 'DEBITO') totalDebito = round2(totalDebito + val);
    else totalCredito = round2(totalCredito + val);
  });

  if (Math.abs(totalDebito - totalCredito) >= 0.01) {
    erros.push(`Lançamento desequilibrado: Débito (${totalDebito.toFixed(2)} MT) ≠ Crédito (${totalCredito.toFixed(2)} MT).`);
  }

  return {
    valido: erros.length === 0,
    erros,
    totalDebito,
    totalCredito,
    equilibrado: Math.abs(totalDebito - totalCredito) < 0.01 && totalDebito > 0
  };
}

