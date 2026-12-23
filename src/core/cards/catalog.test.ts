import { describe, expect, it } from 'vitest';
import { extractCardCatalog } from './catalog';

// Shaped like the real chunk: code before the array and a .map() after it.
const CATALOG_CHUNK = `e.s(["G",0,i],439328);var o=e.i(957423);let s=[{id:"OGN-172",name:"Rebuke",energyCost:2,powerCost:2,type:"Spell",domains:["Chaos"],text:'[ACTION] (Play on your turn or in showdowns.)\\nReturn a unit at a battlefield to its owner\\'s hand.',might:0,imageUrl:"/cards/OGN-172.webp",rarity:"Common",set:"Origins",keywords:["Action"]},{id:"OGN-174",name:"Sai Scout",energyCost:6,type:"Unit",domains:["Chaos"],text:"[VISION]",might:5,set:"Origins",keywords:["Vision"],subtypes:["Poro"]},{id:"VEN-197S",name:"Kennen's Gambit",energyCost:1,powerCost:1,type:"Spell",domains:["Order"],text:"",might:0,set:"Vendetta",keywords:["Action","Assault"],isAltArt:!0,baseCardId:"VEN-197"}].map(e=>({...e,imageUrl:(0,o.y)(e.imageUrl)}));`;

describe('extractCardCatalog', () => {
  it('reads every card in the bundled catalog', () => {
    expect(extractCardCatalog(CATALOG_CHUNK)).toEqual([
      {
        id: 'OGN-172',
        baseCardId: 'OGN-172',
        name: 'Rebuke',
        type: 'Spell',
        domains: ['Chaos'],
        energyCost: 2,
        powerCost: 2,
        might: 0,
        keywords: ['Action'],
        subtypes: [],
        text: "[ACTION] (Play on your turn or in showdowns.)\nReturn a unit at a battlefield to its owner's hand.",
        set: 'Origins',
      },
      {
        id: 'OGN-174',
        baseCardId: 'OGN-174',
        name: 'Sai Scout',
        type: 'Unit',
        domains: ['Chaos'],
        energyCost: 6,
        powerCost: null,
        might: 5,
        keywords: ['Vision'],
        subtypes: ['Poro'],
        text: '[VISION]',
        set: 'Origins',
      },
      {
        id: 'VEN-197S',
        baseCardId: 'VEN-197',
        name: "Kennen's Gambit",
        type: 'Spell',
        domains: ['Order'],
        energyCost: 1,
        powerCost: 1,
        might: 0,
        keywords: ['Action', 'Assault'],
        subtypes: [],
        text: '',
        set: 'Vendetta',
      },
    ]);
  });

  it('returns null for scripts that are not the catalog', () => {
    expect(extractCardCatalog('let t=(e,t)=>({id:e,name:t,cards:[{cardCode:"RAD-139",count:1}]})')).toBeNull();
  });

  it('throws when an entry is missing its id, name or type', () => {
    expect(() => extractCardCatalog('let s=[{id:"OGN-001",name:"No Type"}]')).toThrow('Unexpected card catalog entry');
  });
});
