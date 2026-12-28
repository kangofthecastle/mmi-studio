(function(root){
  function shuffle(values, random=Math.random){const a=[...values];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
  function chooseStations(stations, history, count, category='All', random=Math.random, imported=[]){
    const pool=stations.filter(s=>!s.retired&&(category==='All'||s.category===category));
    const seen=new Set([...imported,...history.map(h=>h.stationId)]);
    const categories=shuffle([...new Set(pool.map(s=>s.category))],random);
    const buckets=categories.map(c=>[...shuffle(pool.filter(s=>s.category===c&&!seen.has(s.id)),random),...shuffle(pool.filter(s=>s.category===c&&seen.has(s.id)),random)]);
    const result=[];
    while(result.length<Math.min(count,pool.length)) for(const bucket of buckets){if(bucket.length&&result.length<count) result.push(bucket.shift().id);}
    return result;
  }
  function remaining(deadline, now){return Math.max(0,deadline-now);}
  function formatTime(ms){const seconds=Math.max(0,Math.ceil(ms/1000));return `${Math.floor(seconds/60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}`;}
  // Missing versions on saved attempts refer to the original published wording.
  function followups(station,version=1){
    if(!Number.isInteger(version)||version<1)throw new Error('The follow-up version is invalid.');
    const values=version===(station.followupVersion||1)?station.followups:station.followupHistory?.[String(version)];
    if(!Array.isArray(values))throw new Error('The follow-up version is unavailable.');
    return values;
  }
  const api={shuffle,chooseStations,remaining,formatTime,followups};
  if(typeof module==='object') module.exports=api;else root.MMI=api;
})(typeof window==='object'?window:{});
