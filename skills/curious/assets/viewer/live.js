// The server reports that .curious/ changed (the agent wrote a node): reload the data, no F5.
export function onChange(callback)
{
    const source = new EventSource('/api/live');
    source.onmessage = () => callback();
}
