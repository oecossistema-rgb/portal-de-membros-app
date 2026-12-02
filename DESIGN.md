# Padrão visual do Portal Ecossistema

Aprovado pelo Rodrigo em 02/12/2026. Referências: Linear (acabamento), Rolex (luxo sóbrio), Mercury (números e minimalismo).

## Regras de ouro
0. **Sofisticação é acabamento, não tamanho.** Os tamanhos de antes ficam (o Rodrigo aprovou a presença deles); o que muda é o detalhe: cor, ícone, contador, estado ativo, consistência. Nada de diminuir letra, menu ou abas sem o ok dele.
   **Só mexer no que ele pediu.** A logo do topo do menu (60 px, brilho azul, "ECOSSISTEMA / MASTER BUSINESS" e a frase) é intocável.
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
- Espaços em múltiplos de 4 px. Menu lateral: 272 px de largura, itens de 40 px, letra 14,5, ícone 18. Abas: letra 14,5 em negrito, contador em pílula, traço na cor da marca. Botão do topo: 44 px.
- Arredondamento: 7–8 px em botões e campos, 12 px em cartões e tabelas, pílula só no botão "Agende uma reunião".

## Componentes
- Menu lateral: itens de 40 px, ícone cinza, ativo com fundo na cor da marca e traço à esquerda, contadores em pílula, um grupo aberto por vez.
- Tabelas: uma caixa com linhas finas, cabeçalho pequeno e apagado, ponto colorido de situação, ação principal pequena + "⋯".
- Botão do topo "Agende uma reunião": pílula preta, texto branco, ícone de videochamada colorido.

## Padrão novo (02/12/2026, aprovado: "tudo no padrão novo")
- **Sem pílula em lugar nenhum.** Cantos: 6 px (botões, campos, etiquetas), 10 px (cartões e painéis), redondo só em foto/avatar.
- **Botões:** principal 40 px (letra 14,5, negrito), secundário 36 px (letra 14), pequeno 32 px. Inclusive o "Agende uma reunião" (preto, cantos de 8).
- **Títulos de página:** 30 px, peso 600, em todas as telas (Portal e Equipe).
- **Filtros = abas:** traço embaixo na cor da marca; número em cinza, sem cápsula.
- **Clique:** todo botão clareia ao passar o mouse, afunda ao apertar, fica apagado quando desligado; foco com contorno da marca.
- **Confirmações:** janela própria do portal (`src/confirmar.tsx`), nunca a janelinha do navegador.
- **Sem emoji como ícone.** Visão geral da equipe sem 3D, só nas cores da marca.
