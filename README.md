# Bot de ofertas do Lar Doce Preço

Bot que escolhe ofertas de produtos para casa pela API oficial de afiliados da Shopee e posta no canal do Telegram [t.me/lardocepreco](https://t.me/lardocepreco).

- Roda a cada 10 minutos pelo GitHub Actions e só age no que estiver na hora: posts do canal, rascunhos do WhatsApp para o dono e resumo noturno com a fila do dia seguinte.
- Regras (horários, faixas de preço, filtros, campanhas): `config/bot.json`.
- Histórico do que foi postado: `estado/`.
- Chaves ficam nos Secrets do repositório, nunca no código.

Teste local sem postar: `node bot.mjs` (simulação) · `node bot.mjs --fila AAAA-MM-DD`.
