import { start } from '../app.js';
import { waitForEvenAppBridge, OsEventTypeList as EventType } from '@evenrealities/even_hub_sdk';

let bridge;
await start({
  async init(input) {
    bridge=await waitForEvenAppBridge();
    const page={containerTotalNum:1,textObject:[{
      containerID:1,containerName:'lyrics',xPosition:4,yPosition:4,width:564,height:276,
      isEventCapture:1,content:'Choose a number on your phone.'
    }]};
    const status=await bridge.createStartUpPageContainer(page);
    if(status!==0 && !await bridge.rebuildPageContainer(page)) throw Error('Failed to open lens page');
    bridge.onEvenHubEvent(event=>{
      const value=event.textEvent??event.sysEvent;
      if(!value)return;
      const type=value.eventType??EventType.CLICK_EVENT;
      if(type===EventType.CLICK_EVENT||type===EventType.SCROLL_BOTTOM_EVENT) input('next');
      else if(type===EventType.SCROLL_TOP_EVENT) input('prev');
      else if(type===EventType.DOUBLE_CLICK_EVENT) input('back');
    });
  },
  async draw(content) {
    if(bridge)await bridge.textContainerUpgrade({containerID:1,containerName:'lyrics',content});
  }
},38,4);
