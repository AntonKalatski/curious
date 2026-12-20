// The server reports that .curious/ changed (the agent wrote a node): reload the data, no F5.
export function onChange(callback)
{
    if (globalThis.__CURIOUS_SNAPSHOT__)
    {
        return;
    }
    const source = new EventSource('/api/live');
    source.onmessage = () => callback();
}
