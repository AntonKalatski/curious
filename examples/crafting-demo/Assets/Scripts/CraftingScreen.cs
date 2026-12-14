public class CraftingScreen
{
    private readonly CraftingBench _bench;

    public void OnCraftClick(string recipeId)
    {
        _bench.Craft(recipeId);
    }
}
