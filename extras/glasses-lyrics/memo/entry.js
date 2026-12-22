import { start } from '../app.js';
import { createGMPlugin } from '@memomind/web';

let gm;
await start({
  async init(input) {
    gm=createGMPlugin();
    await gm.ready();
    await gm.display.createPage();
    gm.device.onButton(event=>{
      if(event.action==='single')input('next');
      else if(event.action==='double')input('prev');
      else if(event.action==='long')input('back');
    });
    // The optional button grant is never required for reading via phone controls.
    const subscription=await gm.device.subscribeEvents(['button']).catch(()=>null);
    addEventListener('pagehide',()=>{
      if(subscription)gm.device.unsubscribeEvents(subscription.subscriptionId).catch(()=>{});
      gm.close();
    },{once:true});
  },
  async draw(text) {
    await gm?.display.updateText({id:1,x:5,y:5,width:585,height:335,border:0,radius:0,text});
  }
},42,5);
