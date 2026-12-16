// BREAKWATER content (agent B): shop (BW.defShop) + Gil's sprite 'gil'. Stock is rolled per player; each player sees only their own.
// Gil's lines show in a speech bubble over the counter ('S' mark), so keep them short (about 45 characters max).
(function () {
  'use strict';
  const BW = window.BW;
  BW.defShop({ keeper: 'Gil',
    lines: {
      enter: [
        'Welcome to Gil\'s. No refunds, no lifeguard.',
        'Oh good, customers. Alive ones, even.',
        'Everything here is gently used. By sharks.',
        'Wipe your fins. I just mopped. The ocean.',
        'Browse all you want. Touch it, you buy it.',
        'Gil\'s Salvage. Prices sink when you do.',
        'You again? Your partner still owes me.',
        'All prices are fair. Fairly high.',
        'Today\'s special: not dying. Ask me how.',
        'Shoes optional. Scrap mandatory.',
      ],
      buy: [
        'Pleasure doing business.',
        'That one only bit me twice.',
        'Great choice. Terrible return policy.',
        'Sold! No take-backsies.',
        'Ka-ching. My retirement fund thanks you.',
        'Treat it well. Or don\'t. It\'s yours now.',
        'Excellent taste. For a diver.',
        'Another happy customer. Probably.',
        'Receipt? Paper gets wet, kid.',
        'Spend more, die less. That\'s the model.',
      ],
      broke: [
        'Scrap first, shopping second.',
        'I take scrap, not compliments.',
        'Window shopping is free. Barely.',
        'Your wallet is lighter than your aim.',
        'No scrap, no service. Ocean rules.',
        'I don\'t do layaway. Or sympathy.',
        'Come back when you\'re less broke.',
        'Nice try. Gil can count.',
        'That\'s cute. Now pay for it.',
        'Credit? Kid, we\'re underwater.',
      ],
      leave: [
        'Come back alive. It helps with sales.',
        'Don\'t drown. Bad for repeat business.',
        'Tell your friends. The living ones.',
        'Mind the door. It bites too.',
        'If you find gold down there, it\'s mine.',
        'Swim safe. Or swim fast. Either works.',
        'Leaving already? Rude, but okay.',
        'Remember Gil when you\'re famous.',
        'No loitering by the exit. It scares money.',
        'Go on, then. The fortress won\'t loot itself.',
      ],
    },
    slots: [{ kind: 'weapon' }, { kind: 'item' }, { kind: 'item' }, { fixed: 'medkit', price: 20 }, { fixed: 'bomb', price: 25 }, { fixed: 'ammo', price: 15 }],
    prices: { C: 25, U: 45, R: 75, L: 120 }, floorMul: [1, 1.15, 1.3], reroll: { base: 10, mul: 2 } });

  // Gil: a grumpy grouper in a salvage visor and a stained apron, leaning on the counter.
  const GIL_PAL = { v: '#2a7a8a', V: '#4fc8d8', g: '#6f9a8a', G: '#a8d0b8', d: '#456a5e', k: '#0a0c14', W: '#ffffff', l: '#c06a5a', L: '#8a3a32', a: '#e8e0c8', A: '#b8a888', y: '#ffd34d', s: '#c8c0a8' };
  BW.art.def('gil', { frames: [[
    '....vvvvvvvv....',
    '...vVVVVVVVVv...',
    '..vvvvvvvvvvvvv.',
    '...gggggggggg...',
    '..gGGgggggWkgg..',
    '..gGgggggggkkgd.',
    '.ggggggddgggggdd',
    '.gglllllllllgddd',
    '.ggLLLLLLLLLggd.',
    '..gdgdgdgdgdgg..',
    '...aaaaayaaaa...',
    '..gaaAaaaaAaag..',
    '.ggaaaaaaaaaagg.',
    'sssssssssssssss.',
  ], [
    '....vvvvvvvv....',
    '...vVVVVVVVVv...',
    '..vvvvvvvvvvvvv.',
    '...gggggggggg...',
    '..gGGgggggkkgg..',
    '..gGgggggggkkgd.',
    '.ggggggddgggggdd',
    '.gglllllllllgddd',
    '.ggLkkkkkkkLggd.',
    '..gLLLLLLLLLgg..',
    '...aaaaayaaaa...',
    '..gaaAaaaaAaag..',
    '.ggaaaaaaaaaagg.',
    'sssssssssssssss.',
  ]], pal: GIL_PAL });
})();
