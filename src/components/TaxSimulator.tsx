/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { 
  Calculator, 
  Percent, 
  Info,
  Briefcase
} from 'lucide-react';
import { calcularFolhaSalario, calcularSimulacaoRescisao13Mes } from '../db_tax';

export default function TaxSimulator() {
  const [modo, setModo] = useState<'mensal' | 'rescisao'>('mensal');
  const [salarioBase, setSalarioBase] = useState<number>(25000);
  const [diasFaltas, setDiasFaltas] = useState<number>(0);
  const [dependentes, setDependentes] = useState<number>(2);

  // Estados para simulador de 13º Mês, Férias e Indemnização (Lei nº 13/2023)
  const [mesesTrabalhadosAno, setMesesTrabalhadosAno] = useState<number>(12);
  const [anosServico, setAnosServico] = useState<number>(2);
  const [diasFeriasNaoGozados, setDiasFeriasNaoGozados] = useState<number>(15);
  const [tipoCessacao, setTipoCessacao] = useState<'Sem_Justa_Causa_Empregador' | 'Com_Justa_Causa_Trabalhador' | 'Caducidade_Prazo_Certo' | 'Pedido_Demissao'>('Sem_Justa_Causa_Empregador');
  const [mesesRestantesContrato, setMesesRestantesContrato] = useState<number>(3);

  const res = calcularFolhaSalario(salarioBase, diasFaltas, dependentes);
  const resRescisao = calcularSimulacaoRescisao13Mes({
    salarioBase,
    mesesTrabalhadosAno,
    anosServico,
    diasFeriasNaoGozados,
    tipoCessacao,
    mesesRestantesContrato
  });

  const salarioBrutoReal = Math.max(0, salarioBase - res.descontoFaltas);
  const percentagemLiquido = salarioBase > 0 ? (res.salarioLiquido / salarioBase) * 100 : 0;
  const percentagemDescontos = salarioBase > 0 ? (res.totalDescontos / salarioBase) * 100 : 0;

  return (
    <div id="simulator_panel" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Simulador Fiscal & Laboral (Moçambique)</h2>
          <p className="text-xs text-slate-500">
            Calcule salário líquido mensal (INSS 3%/4% + IRPS Lei 11/2025) ou 13º mês, férias e rescisões (Lei nº 13/2023).
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setModo('mensal')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              modo === 'mensal' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Salário Mensal (IRPS / INSS)
          </button>
          <button
            type="button"
            onClick={() => setModo('rescisao')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              modo === 'rescisao' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            13º Mês, Férias & Rescisão
          </button>
        </div>
      </div>

      {modo === 'mensal' ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-5">
            <h3 className="font-bold text-slate-800 text-sm border-b border-slate-50 pb-3 flex items-center gap-2">
              <Calculator className="text-blue-900" size={18} />
              Parâmetros Salariais
            </h3>

            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="text-xs font-semibold text-slate-700">Salário Base Mensal (MT)</label>
                <span className="text-xs font-mono font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded tabular-nums">
                  {salarioBase.toLocaleString('pt-MZ')} MT
                </span>
              </div>
              <input
                type="range"
                min="5000"
                max="300000"
                step="1000"
                value={salarioBase}
                onChange={(e) => setSalarioBase(Number(e.target.value))}
                className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-blue-900"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>5.000 MT</span>
                <span>150.000 MT</span>
                <span>300.000 MT</span>
              </div>
              <input
                type="number"
                min="0"
                value={salarioBase}
                onChange={(e) => setSalarioBase(Math.max(0, Number(e.target.value) || 0))}
                className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-1 focus:ring-blue-950"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="text-xs font-semibold text-slate-700">Faltas Injustificadas no Mês (Dias)</label>
                <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded">
                  {diasFaltas} Dias
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="30"
                step="1"
                value={diasFaltas}
                onChange={(e) => setDiasFaltas(Number(e.target.value))}
                className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-red-500"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>0 Dias</span>
                <span>15 Dias</span>
                <span>30 Dias</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">N.º Dependentes Declarados</label>
              <select
                value={dependentes}
                onChange={(e) => setDependentes(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-950"
              >
                <option value={0}>0 Filhos / Sem dependentes</option>
                <option value={1}>1 Dependente</option>
                <option value={2}>2 Dependentes</option>
                <option value={3}>3 Dependentes</option>
                <option value={4}>4 ou mais Dependentes</option>
              </select>
              <p className="text-[10px] text-slate-400">
                Dedução por dependentes aplicada conforme tabela mensal Art. 65-A do CIRPS (Lei nº 11/2025).
              </p>
            </div>
          </div>

          <div className="lg:col-span-3 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <h3 className="font-bold text-slate-800 text-sm border-b border-slate-50 pb-3 flex items-center gap-2">
                <Percent className="text-emerald-600" size={18} />
                Estrutura de Deduções & Encargo Patronal
              </h3>

              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>Rendimento Líquido: {percentagemLiquido.toFixed(1)}%</span>
                  <span>Deduções Totais: {percentagemDescontos.toFixed(1)}%</span>
                </div>
                <div className="w-full h-3.5 bg-slate-100 rounded-md overflow-hidden flex">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, percentagemLiquido)}%` }}
                    className="h-full bg-emerald-600"
                    title="Salário Líquido"
                  />
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, percentagemDescontos)}%` }}
                    className="h-full bg-rose-500"
                    title="Total Descontado"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-semibold block uppercase">Bruto Após Faltas</span>
                  <span className="text-base font-bold text-slate-800 mt-1 block tabular-nums">
                    {salarioBrutoReal.toLocaleString('pt-MZ')} MT
                  </span>
                  {res.descontoFaltas > 0 && (
                    <span className="text-[10px] text-red-500 font-medium">
                      Dedução: -{res.descontoFaltas.toLocaleString('pt-MZ')} MT ({res.diasFaltas} dias)
                    </span>
                  )}
                </div>

                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-semibold block uppercase">INSS Trabalhador (3%)</span>
                  <span className="text-base font-bold text-slate-800 mt-1 block tabular-nums">
                    {res.inssTrabalhador.toLocaleString('pt-MZ')} MT
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium block">
                    INSS Patronal (4%): {res.inssEmpresa.toLocaleString('pt-MZ')} MT · Custo Total: {(salarioBrutoReal + res.inssEmpresa).toLocaleString('pt-MZ')} MT
                  </span>
                </div>

                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-semibold block uppercase">IRPS Retenção na Fonte (M/19)</span>
                  <span className="text-base font-bold text-slate-800 mt-1 block tabular-nums">
                    {res.irpsConstatado.toLocaleString('pt-MZ')} MT
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium block">
                    Base Art. 65-A (Bruto Ajustado): {res.salarioTributavel.toLocaleString('pt-MZ')} MT
                  </span>
                </div>

                <div className="bg-emerald-50/60 p-3.5 rounded-xl border border-emerald-200">
                  <span className="text-[10px] text-emerald-700 font-extrabold block uppercase">Vencimento Líquido Final</span>
                  <span className="text-lg font-extrabold text-emerald-700 mt-1 block tabular-nums">
                    {res.salarioLiquido.toLocaleString('pt-MZ')} MT
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium block">
                    Valor líquido pronto para pagamento e emissão de recibo A4
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100 flex gap-3">
              <Info className="text-blue-900 shrink-0" size={18} />
              <div className="space-y-1">
                <p className="font-bold text-blue-950 text-xs">Metodologia de Cálculo IRPS & INSS (AT / SISSMO)</p>
                <p className="text-[10px] text-blue-900 leading-relaxed">
                  Deduzem-se primeiro as faltas injustificadas (Salário / 30 × Dias). Nos termos do Art. 65-A do CIRPS, a tabela mensal do IRPS (0% até 20.249,99 MT; 10% a 32% acima, com dedução por dependentes) aplica-se diretamente sobre a remuneração bruta ajustada, sendo o INSS trabalhador (3%) deduzido paralelamente no apuramento do líquido. O empregador suporta 4% adicionais de INSS patronal (total 7% no SISSMO até dia 10).
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <h3 className="font-bold text-slate-800 text-sm border-b border-slate-50 pb-3 flex items-center gap-2">
              <Briefcase className="text-blue-900" size={18} />
              Parâmetros de Fim de Ano / Rescisão
            </h3>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Salário Base Contratual (MT)</label>
              <input
                type="number"
                min="0"
                value={salarioBase}
                onChange={(e) => setSalarioBase(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Meses Trabalhados no Ano</label>
                <input
                  type="number"
                  min="0"
                  max="12"
                  value={mesesTrabalhadosAno}
                  onChange={(e) => setMesesTrabalhadosAno(Math.min(12, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Anos de Antiguidade</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={anosServico}
                  onChange={(e) => setAnosServico(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Dias de Férias Não Gozados (0–30)</label>
              <input
                type="number"
                min="0"
                max="30"
                value={diasFeriasNaoGozados}
                onChange={(e) => setDiasFeriasNaoGozados(Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Modalidade de Cessação (Lei 13/2023)</label>
              <select
                value={tipoCessacao}
                onChange={(e) => setTipoCessacao(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold"
              >
                <option value="Sem_Justa_Causa_Empregador">Rescisão s/ Justa Causa (Empregador — 30 dias/ano)</option>
                <option value="Com_Justa_Causa_Trabalhador">Rescisão c/ Justa Causa (Trabalhador — 45 dias/ano)</option>
                <option value="Caducidade_Prazo_Certo">Denúncia Antecipada Prazo Certo</option>
                <option value="Pedido_Demissao">Demissão Voluntária do Trabalhador</option>
              </select>
            </div>
            {tipoCessacao === 'Caducidade_Prazo_Certo' && (
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Meses Vincendos até Termo do Contrato</label>
                <input
                  type="number"
                  min="0"
                  value={mesesRestantesContrato}
                  onChange={(e) => setMesesRestantesContrato(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold"
                />
              </div>
            )}
          </div>

          <div className="lg:col-span-3 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <h3 className="font-bold text-slate-800 text-sm border-b border-slate-50 pb-3">
                Apuramento Laboral MPME (Lei nº 13/2023)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-semibold text-slate-500 uppercase block">13º Salário Proporcional ({mesesTrabalhadosAno}/12)</span>
                  <span className="text-lg font-extrabold text-slate-900 tabular-nums mt-1 block">
                    {resRescisao.decimoTerceiroProporcional.toLocaleString('pt-MZ')} MT
                  </span>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-semibold text-slate-500 uppercase block">Férias Não Gozadas ({diasFeriasNaoGozados} dias)</span>
                  <span className="text-lg font-extrabold text-slate-900 tabular-nums mt-1 block">
                    {resRescisao.subsidioFeriasNaoGozadas.toLocaleString('pt-MZ')} MT
                  </span>
                </div>
                <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                  <span className="text-[10px] font-semibold text-amber-800 uppercase block">Indemnização por Antiguidade</span>
                  <span className="text-lg font-extrabold text-amber-900 tabular-nums mt-1 block">
                    {resRescisao.indemnizacao.toLocaleString('pt-MZ')} MT
                  </span>
                </div>
                <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-200">
                  <span className="text-[10px] font-semibold text-emerald-700 uppercase block">Total Ilíquido de Direitos</span>
                  <span className="text-xl font-black text-emerald-700 tabular-nums mt-1 block">
                    {resRescisao.totalIlíquidoDireitos.toLocaleString('pt-MZ')} MT
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100 flex gap-3">
              <Info className="text-blue-900 shrink-0" size={18} />
              <div className="space-y-1">
                <p className="font-bold text-blue-950 text-xs">Enquadramento Legal</p>
                <p className="text-[11px] text-blue-900 leading-relaxed">{resRescisao.fundamentacao}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
