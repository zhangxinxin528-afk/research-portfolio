import {compute,trial} from './graph-solve.js';
self.onmessage=({data:{project,id,prior}})=>{
 try{self.postMessage({result:id?trial(project,id,prior):compute(project)})}
 catch(e){self.postMessage({error:e.message,unitId:e.unitId})}
};
