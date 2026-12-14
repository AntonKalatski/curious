public class CraftingBench
{
    private readonly RecipeBook _recipes;
    private readonly Inventory _inventory;
    private readonly CraftAudio _audio;

    public bool Craft(string recipeId)
    {
        var recipe = _recipes.Find(recipeId);
        if (!_inventory.HasAll(recipe.Cost)) return false;
        _inventory.Consume(recipe.Cost);
        _inventory.Add(recipe.Output);
        _audio.PlaySuccess();
        return true;
    }
}
