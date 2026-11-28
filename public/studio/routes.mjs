const base=new URL('../',import.meta.url);
export const dashboardURL=()=>new URL('dashboard.html',base);
export const apiURL=(name)=>new URL(`api/${name}`,base);
export const openSharedURL=(token)=>{
  const url=dashboardURL();url.searchParams.set('open','1');url.hash=new URLSearchParams({shared:token});return url;
};
