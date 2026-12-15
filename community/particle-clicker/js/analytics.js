// Harbor Arcade: Google Analytics removed. This stub keeps the same API so the
// rest of the game works unchanged, but it never sends anything.
var analytics =
{
    enabled: false,
    screens: { main: 'Main screen', about: 'About', achievements: 'Achievements', info: 'Physics information' },
    events: {
        categoryResearch: 'Research', categoryHR: 'HR', categoryUpgrades: 'Upgrades',
        actionResearch: 'Research', actionHire: 'Hire', actionBuy: 'Buy'
    },
    init: function() {},
    sendScreen: function(type) {},
    sendEvent: function(category, action, label, value) {}
};
