import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { ArtigoItem } from '../types';
import {
  BUSINESS_SECTORS,
  BusinessSectorId,
  filterSectorKeywords,
  normalizeSearchText,
  SectorKeywordSuggestion
} from '../data/sectorKeywords';

export interface AutocompleteSelection {
  text: string;
  source: 'artigo' | 'keyword';
  artigo?: ArtigoItem;
  keyword?: SectorKeywordSuggestion;
}

interface SectorKeywordAutocompleteProps {
  value: string;
  onChangeText: (text: string) => void;
  onSelectSuggestion?: (sel: AutocompleteSelection) => void;
  sector: BusinessSectorId;
  onChangeSector?: (sector: BusinessSectorId) => void;
  showSectorSelector?: boolean;
  context?: 'compra' | 'venda' | 'caixa' | 'imobilizado' | 'todos';
  artigos?: ArtigoItem[];
  placeholder?: string;
  required?: boolean;
  accentColor?: 'blue' | 'emerald' | 'slate';
  inputClassName?: string;
}

export const SectorKeywordAutocomplete: React.FC<SectorKeywordAutocompleteProps> = ({
  value,
  onChangeText,
  onSelectSuggestion,
  sector,
  onChangeSector,
  showSectorSelector = true,
  context = 'todos',
  artigos = [],
  placeholder = 'Escreva as primeiras palavras do item ou serviço...',
  required = false,
  accentColor = 'blue',
  inputClassName = ''
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const matchedArtigos = useMemo(() => {
    const q = normalizeSearchText(value);
    const list = artigos.filter(a => {
      if (context === 'venda' && a.tipo === 'Produto' && a.stock_atual < 0) return true;
      if (!q) return true;
      const nome = normalizeSearchText(a.nome);
      const cod = normalizeSearchText(a.codigo);
      return nome.includes(q) || cod.includes(q);
    });
    return list
      .sort((a, b) => {
        if (!q) return a.nome.localeCompare(b.nome);
        const aStarts = normalizeSearchText(a.nome).startsWith(q) ? 1 : 0;
        const bStarts = normalizeSearchText(b.nome).startsWith(q) ? 1 : 0;
        return bStarts - aStarts || a.nome.localeCompare(b.nome);
      })
      .slice(0, 5);
  }, [artigos, value, context]);

  const matchedKeywords = useMemo(
    () =>
      filterSectorKeywords({
        query: value,
        sector,
        context,
        limit: 8
      }),
    [value, sector, context]
  );

  const combinedItems: AutocompleteSelection[] = useMemo(() => {
    const items: AutocompleteSelection[] = [];
    matchedArtigos.forEach(art => {
      items.push({
        text: art.nome,
        source: 'artigo',
        artigo: art
      });
    });
    matchedKeywords.forEach(kw => {
      items.push({
        text: kw.keyword,
        source: 'keyword',
        keyword: kw
      });
    });
    return items;
  }, [matchedArtigos, matchedKeywords]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [value, sector, combinedItems.length]);

  const ringClass =
    accentColor === 'emerald'
      ? 'focus:ring-emerald-800'
      : accentColor === 'slate'
      ? 'focus:ring-slate-900'
      : 'focus:ring-blue-900';

  const handlePick = (sel: AutocompleteSelection) => {
    onChangeText(sel.text);
    onSelectSuggestion?.(sel);
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }
    if (!isOpen || combinedItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx(i => (i + 1) % combinedItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx(i => (i - 1 + combinedItems.length) % combinedItems.length);
    } else if (e.key === 'Enter' && combinedItems[highlightIdx]) {
      e.preventDefault();
      handlePick(combinedItems[highlightIdx]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      {showSectorSelector && onChangeSector && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
            Sector:
          </span>
          <select
            value={sector}
            onChange={e => {
              onChangeSector(e.target.value as BusinessSectorId);
              setIsOpen(true);
            }}
            className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-900 cursor-pointer"
            aria-label="Filtrar itens por sector"
          >
            {BUSINESS_SECTORS.map(sec => (
              <option key={sec.id} value={sec.id}>
                {sec.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-2.5 text-slate-400 pointer-events-none" size={14} />
        <input
          type="text"
          required={required}
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={e => {
            onChangeText(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full pl-8 pr-8 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 ${ringClass} text-xs ${inputClassName}`}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setIsOpen(o => !o)}
          className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
          aria-label="Mostrar sugestões de palavras-chave"
        >
          <ChevronDown size={15} />
        </button>
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 z-50 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100">
          {combinedItems.length === 0 ? (
            <div className="px-3 py-2.5 text-[11px] text-slate-500">
              Nenhuma palavra-chave sugerida para "{value}". Pode prosseguir com texto livre.
            </div>
          ) : (
            combinedItems.map((sel, idx) => {
              const active = idx === highlightIdx;
              if (sel.source === 'artigo' && sel.artigo) {
                const art = sel.artigo;
                const price = context === 'compra' ? art.preco_compra : art.preco_venda;
                return (
                  <button
                    key={`art_${art.id}`}
                    type="button"
                    onMouseDown={e => {
                      e.preventDefault();
                      handlePick(sel);
                    }}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{art.nome}</p>
                      <p className="text-[10px] text-slate-500">
                        Catálogo Interno · {art.codigo} · {art.tipo} · IVA {art.taxa_iva}%
                      </p>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-800 shrink-0">
                      {price.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                    </span>
                  </button>
                );
              }

              const kw = sel.keyword!;
              return (
                <button
                  key={kw.id}
                  type="button"
                  onMouseDown={e => {
                    e.preventDefault();
                    handlePick(sel);
                  }}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 truncate">{kw.keyword}</p>
                    <p className="text-[10px] text-slate-500">
                      {kw.sectorLabel}
                      {kw.contaPgc ? ` · Conta ${kw.contaPgc}` : ''}
                      {typeof kw.taxaIva === 'number' ? ` · IVA ${kw.taxaIva}%` : ''}
                    </p>
                  </div>
                  <span className="text-[10px] font-medium text-blue-900 shrink-0">
                    Selecionar
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
