import HomePage from './_src/components/homePage';
import { getItemData } from './_src/utils/itemsData';
import { countDisplayItems } from './_src/utils/itemList';

export const revalidate = 300;

export default async function Home() {
    let itemCount = null;
    try {
        itemCount = countDisplayItems(await getItemData());
    } catch (e) {
        itemCount = null;
    }
    return <HomePage itemCount={itemCount} />;
}
