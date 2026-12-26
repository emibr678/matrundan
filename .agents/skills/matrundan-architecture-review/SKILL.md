---
name: matrundan-architecture-review
description: Pröva tekniska vägval, datagränser och negativa fall före implementation eller vid riskgranskning.
---

Utgå från beslutat behov, aktuell kod, datamodell och
[arkitekturen](../../../docs/architecture.md) med berörda specialistdokument.

1. Följ läsning och skrivning från klient till lagrad effekt. Ange vilka
   identiteter och beroenden som kan betros och var behörighet kontrolleras.
2. Jämför minsta säkra lösning med alternativet att återanvända befintligt
   flöde. Bedöm relevanta RLS-policyer, RPC-anrop, migration, kompatibilitet
   och återställning.
3. Koppla varje väsentligt krav till ett motexempel med förvillkor, handling
   och förväntat svar samt lagrat tillstånd. Pröva exempelvis fel grupp,
   otillåten roll, informationsläckage eller samtidiga anrop där det är relevant.

Lämna rekommendation, avvägning, källhänvisningar och kvarvarande risker.
Skilj statisk bedömning från körda prov. Ändra inga data eller behörigheter.
