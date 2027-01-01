import test from 'node:test';
import assert from 'node:assert/strict';
import {loadImage} from '@napi-rs/canvas';
import {CanvasService} from '../src/services/canvas-service.js';
import {getItemDropById} from '../src/services/item-drop-catalog.js';
test('item-drop notification renderer returns a 1920x1080 PNG',async()=>{
 const renderer=new CanvasService();const image=await renderer.itemDrop({item:getItemDropById('itm_001'),group:'OCARLIZ Test Group',expiresAt:Date.now()+60000});
 assert.ok(Buffer.isBuffer(image));assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 const decoded=await loadImage(image);assert.equal(decoded.width,1920);assert.equal(decoded.height,1080);
});
