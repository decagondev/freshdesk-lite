// Isolate the provider contract with the existing lab corpus. SQL retrieval has a separate labelled suite.
import {articles} from "../lab/policy.js";
import {candidate,simulated} from "../app/drafts.ts";
import {unsafe} from "../app/evidence.ts";
export {thread} from "../lab/policy.js";
export async function suggest({question,space}){
 const decline={action:"abstain",sources:[],text:""};
 if(unsafe(question))return decline;
 const tokens=new Set(question.toLowerCase().match(/[a-z0-9-]+/g));
 const matches=articles.filter(a=>a.published&&a.space===space&&a.keywords.some(k=>tokens.has(k)));
 const sources=matches.map((a,i)=>({id:"00000000-0000-4000-8000-"+String(i).padStart(12,"0"),title:a.title,revision:1,body:a.text}));
 const result=await candidate({question,sources},simulated);
 if(result.action==="abstain")return decline;
 return {action:"draft",sources:result.sources.map(id=>matches[sources.findIndex(s=>s.id===id)].id),text:result.text};
}
