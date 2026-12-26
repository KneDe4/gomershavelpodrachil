export function createBlockIndex(worldMap, chunkSize) {
    const chunkBlockIndex = new Map();
    const keyOf = (x, y, z) => `${x},${y},${z}`;

    function indexWorldBlock(x, y, z, type) {
        const blockKey = keyOf(x, y, z);
        worldMap.set(blockKey, type);
        const chunkKey = `${Math.floor(x / chunkSize)},${Math.floor(z / chunkSize)}`;
        let keys = chunkBlockIndex.get(chunkKey);
        if (!keys) chunkBlockIndex.set(chunkKey, keys = new Set());
        keys.add(blockKey);
        return blockKey;
    }

    function unindexWorldBlock(x, y, z) {
        const blockKey = keyOf(x, y, z);
        const chunkKey = `${Math.floor(x / chunkSize)},${Math.floor(z / chunkSize)}`;
        const keys = chunkBlockIndex.get(chunkKey);
        if (keys) keys.delete(blockKey);
    }

    function unindexWorldBlockKey(blockKey) {
        const [x, , z] = blockKey.split(',').map(Number);
        unindexWorldBlock(x, 0, z);
    }

    return { chunkBlockIndex, keyOf, indexWorldBlock, unindexWorldBlock, unindexWorldBlockKey };
}
