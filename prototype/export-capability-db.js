/* Export OWPick's own capability database for review. No network or pairwise hand-authored matrix. */
'use strict';
const {cards}=require('../core/capability/hero-capabilities');
const rows=Object.values(cards);
const reviewQueue=rows.filter(c=>c.status==='provisional'||c.provenance.status!=='partial-field-audit').map(c=>({id:c.id,name:c.cn,source:c.provenance.officialPage,status:c.status,sourceStatus:c.provenance.status,note:c.note}));
process.stdout.write(JSON.stringify({schema:1,version:'3.0.0-alpha.1',roster:rows.length,fieldAudited:rows.filter(c=>c.provenance.fieldEvidence.length).length,heroes:rows,reviewQueue},null,2)+'\n');
