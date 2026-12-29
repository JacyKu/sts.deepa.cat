// Helpers for starting the versioned item-database fetch before hydration.
// The builder and build-link pages pass only the data versions in their HTML;
// this script kicks the fetch + JSON parse off immediately and siteDataClient
// adopts the resulting promise when the client component mounts.
export function itemsDataUrl(itemsVersion) {
    return itemsVersion ? `/api/v2/items/all?v=${encodeURIComponent(itemsVersion)}` : '/api/v2/items/all';
}

export function itemsBootstrapScript(itemsUrl) {
    return `(function(){try{var u=${JSON.stringify(itemsUrl)};if(window.__stsItemsBootstrap&&window.__stsItemsBootstrap.url===u)return;var p=fetch(u,{credentials:'include'}).then(function(r){return r.ok?r.json():Promise.reject(new Error('HTTP '+r.status));});window.__stsItemsBootstrap={url:u,promise:p};p.catch(function(){});}catch(e){}})();`;
}
