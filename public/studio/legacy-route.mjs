import {dashboardURL} from './routes.mjs';

const params=new URLSearchParams(location.search);
if(params.has('view')||params.has('presenter')||new URLSearchParams(location.hash.slice(1)).has('shared')||location.hash.startsWith('#view=')){
  const target=dashboardURL();target.search=location.search;target.hash=location.hash;location.replace(target);
}
