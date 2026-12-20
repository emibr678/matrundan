---
name: matrundan-delivery-review
description: Granska en avgränsad kandidat oberoende mot godkänt scope, bas och exakt head.
---

Läs [AGENTS.md](../../../AGENTS.md), [arbetsflödet](../../../docs/development-workflow.md)
och relevanta lokala regler. Kontrollera bas, head och hela diffen innan du
tar del av utförarens slutsatser.

1. Följ ändrade flöden mot acceptanskriterierna. Leta efter regressioner,
   oavsiktligt scope, säkerhetsbrister och luckor i testerna. Jämför vad
   som visas med det som faktiskt sparas. Följ både lyckade och avbrutna
   förlopp hela vägen till berörda mottagare. Vem ser vad, vem framstår som
   ansvarig och hur kan drift skilja orsaker åt utan att röja privata data?
2. Välj ett eget motexempel vid väsentlig risk. Använd
   [arkitekturmetoden](../matrundan-architecture-review/SKILL.md) vid datarisk
   och [UX-metoden](../matrundan-ux-design-review/SKILL.md) för GUI.
   Bedöm även svensk copy. Begär saknad evidens från huvudagenten.
3. Rapportera prioriterade styrkta fynd med fil och rad eller reproduktion,
   konsekvens och riktat regressionstest. Kontrollera rättelser mot ny head
   innan äldre fynd förs vidare.

Ge GO eller NO-GO för angivet scope med underlag, begränsningar och öppna
frågor. Håll hypoteser åtskilda från fel. Ingen ändring eller merge.
