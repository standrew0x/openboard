// Existing regression suites exercise the normal editor, not the first-run experience.
// Dismiss the real welcome screen (when present) instead of creating a demo board.
export async function skipOnboarding(page){
 await page.waitForFunction(()=>localStorage.getItem('openboard-onboarding-v1')!==null,null,{timeout:15000});
 const skip=page.locator('#onboard-skip');
 if(await skip.isVisible())await skip.click();
}
// Occasional controls live behind Tools & settings; open that panel before using one.
export async function openTools(page){
 if(!await page.locator('#library-more-panel').isVisible())await page.locator('#library-more').click();
}
