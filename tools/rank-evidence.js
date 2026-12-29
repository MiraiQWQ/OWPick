'use strict';
// Offline experiment only. Pass one directional pair from a single snapshot.
const tiers = ['bronze','silver','gold','platinum','emerald','diamond','master','grandmaster'];

function estimate(batch, query, k = 100) {
  const index = tiers.indexOf(query.rank);
  if (index < 0 || !['5v5','6v6'].includes(query.mode) ||
      !Number.isFinite(k) || k <= 0 ||
      !['source','date','mode','a','b'].every(key => query[key] && batch[key] === query[key])) {
    throw new Error('Invalid rank or inconsistent snapshot');
  }
  const rows = tiers.map((rank, i) => {
    const item = batch.ranks?.[rank];
    const rating = Number.isFinite(item?.rating) ? item.rating : null;
    const counts = [item?.players, item?.reversePlayers];
    const n = counts.every(x => Number.isSafeInteger(x) && x >= 0) ? Math.min(...counts) : null;
    return { rank, rating, n, distance: Math.abs(index-i), usable: rating !== null && n >= 50 };
  });
  const target = rows[index];
  if (query.rank === 'grandmaster') {
    return {raw:target.rating,n:target.n,parts:[],score:null,confidence:'unknown',insufficient:true};
  }
  const parts = [];
  const hasAll = Number.isFinite(batch.all);
  if (target.usable) {
    parts.push({rank: target.rank, rating: target.rating, weight: hasAll ? target.n/(target.n+k) : 1});
  }
  if (hasAll) {
    let remaining = 1 - (parts[0]?.weight ?? 0);
    for (const distance of [1,2]) {
      const near = rows.filter(r => r.usable && r.distance === distance);
      if (!near.length) continue;
      const total = near.reduce((sum,r) => sum+r.n,0);
      const share = remaining * Math.min(.5, total/(total+k));
      for (const r of near) parts.push({rank:r.rank, rating:r.rating, weight:share*r.n/total});
      remaining -= share;
      break;
    }
    parts.push({rank:'all', rating:batch.all, weight:remaining});
  }
  return {
    raw: target.rating, n: target.n, parts,
    score: parts.length ? parts.reduce((sum,p) => sum+p.rating*p.weight,0) : null,
    confidence: target.usable ? (target.n >= 200 ? 'higher' : 'low') :
      parts.length > 1 ? 'low' : 'unknown'
  };
}
module.exports = {estimate};
