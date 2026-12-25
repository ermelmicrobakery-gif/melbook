# Melbook

App per piccoli produttori alimentari: ordini e banco, produzione e stock, ricette e margini, conti del mese, autocontrollo. Norvegese e inglese. Funziona anche senza rete e si installa sul telefono dalla schermata Home.

## Andare online
Il database è già pronto su Supabase (progetto "torgklar", Stoccolma) e `js/config.js` è già collegato. Restano:
1. **Pubblicare la cartella** su un hosting con https, per esempio GitHub Pages in un repository dedicato.
2. **Supabase > Authentication > URL Configuration:** metti l'indirizzo dell'app come Site URL e tra i Redirect URLs. Senza questo passo i link di conferma via e-mail portano a una pagina che non esiste.
3. **Supabase > Authentication:** password minima di 10 caratteri, conferma via e-mail attiva.
4. **E-mail:** per utenti veri collega un servizio di invio tuo (SMTP). Quello incluso è solo per le prove.
5. In `js/config.js` compila CONTACT (contatto) e OPERATOR (responsabile): compaiono nell'informativa. **Mai la chiave segreta (service_role).**
6. A ogni aggiornamento aumenta il numero nella riga `const V = 'app-22'` di `sw.js`.

`supabase/schema.sql` e poi `supabase/website-link.sql` servono solo per ricreare il database da un'altra parte.

## Vipps
Economia > Vipps: si carica il report CSV scaricato dal portale Vipps (Reports). Nomi, telefoni e messaggi dei clienti non vengono letti. Le commissioni reali sostituiscono la stima.

## Prima di aprirla ad altri
- Nome: controlla che sia libero come marchio e come dominio. Compare in `js/config.js`, `index.html` e `manifest.webmanifest`.
- Privacy: completa e fai rileggere `privacy.html`. Chi usa l'app ti affida i dati dei propri clienti: serve un accordo sul trattamento dei dati (databehandleravtale) con loro e con Supabase.
- Passa al piano a pagamento di Supabase: quello gratuito va in pausa se resta inattivo.
- Il piano di autocontrollo è un modello di partenza: ogni attività deve adattarlo.

## Portare dentro i dati di Er Mel
Nel gestionale: Backup > Scarica backup. Nell'app: Impostazioni > Importa backup. I totali usano prezzi e costi di oggi, perché il gestionale non conserva quelli vecchi. Da lì in poi l'app blocca i costi quando la data è passata. La scheda Sito non è inclusa: vale solo per il sito di Er Mel.

## Per chi sviluppa
Nessuna compilazione. `js/core.js` contiene i calcoli, `js/store.js` i dati e la sincronizzazione, `js/app.js` le schermate, `js/i18n.js` i testi. Prove: `npm test`.
