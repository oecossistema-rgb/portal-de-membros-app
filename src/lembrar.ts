// Guarda um estado da tela (aba interna, filtro, item aberto) só nesta aba do navegador,
// para que ao atualizar a página a pessoa volte exatamente para onde estava (02/12/2026).
import { useEffect, useState } from "react";

export function useLembrar<T>(chave: string, inicial: T): [T, (v: T) => void] {
  const k = `portal-lembrar:${chave}`;
  const [v, setV] = useState<T>(() => {
    try { const s = sessionStorage.getItem(k); return s !== null ? (JSON.parse(s) as T) : inicial; } catch { return inicial; }
  });
  useEffect(() => {
    try { if (v === null || v === undefined) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento: segue normal */ }
  }, [k, v]);
  return [v, setV];
}
