# Padrão visual do Portal Ecossistema

Aprovado pelo Rodrigo em 02/12/2026. Referências: Linear (acabamento), Rolex (luxo sóbrio), Mercury (números e minimalismo).

## Regras de ouro
1. **Referência enviada pelo Rodrigo é reproduzida igual** (cor, formato, tamanho). Nada de reinterpretar.
2. **Nada de estilo feito à mão dentro de uma tela.** Toda tela usa as cores (`--p-*`), os estilos de `src/ui.ts` e os componentes de `src/Cabecalho.tsx` (Cabecalho, Abas, Etiqueta, MaisAcoes).
3. **Um botão principal por tela.** O resto vai para o "⋯".
4. **Ícones só da família Lucide** (via `<Ic n="…" />` em `src/Visao.tsx`), espessura 1,6, tamanho 16 no menu e nas tabelas.

## Cores
- Escuro: fundo grafite quente `#0F1011`, camadas `#17181A` / `#1C1D1F`, linhas `#232427`, texto off-white `#ECEBE7` (nunca branco puro), apoio `#8D8B86`.
- Claro: fundo off-white quente `#F7F6F3`, cartões brancos, texto `#1C1B19`, verde profundo da marca `#14503B`.
- Ouro `#D2AE63` só no que importa (ação principal, destaque de dinheiro). Situações: laranja = em andamento, azul = aguardando, verde = concluído, vermelho = problema.

## Letras
- Inter (instalada no portal). Títulos de página 26/600, seções 17/600, texto 13,5–14, apoio 12–12,5.
- Números com largura fixa (`tabular-nums`) em tabelas e valores.

## Medidas
- Espaços em múltiplos de 4 px. Altura de controles: 30 px (compacto) e 44 px (botão de destaque do topo).
- Arredondamento: 7–8 px em botões e campos, 12 px em cartões e tabelas, pílula só no botão "Agende uma reunião".

## Componentes
- Menu lateral: itens de 30 px, ícone apagado, ativo com fundo sutil, contadores cinza discretos, um grupo aberto por vez.
- Tabelas: uma caixa com linhas finas, cabeçalho pequeno e apagado, ponto colorido de situação, ação principal pequena + "⋯".
- Botão do topo "Agende uma reunião": pílula preta, texto branco, ícone de videochamada colorido.
