export function createVoxelRaycaster({ THREE, player, worldMap, keyOf, isWorldReady }) {
    return function raycastVoxel(maxDist = 5.5) {
        if (!player || !worldMap || !isWorldReady()) return null;

        const eye = new THREE.Vector3(player.pos.x, player.pos.y + 1.56, player.pos.z);
        const dir = new THREE.Vector3(0, 0, -1)
            .applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'))
            .normalize();
        let prevX = Math.floor(eye.x + 0.5);
        let prevY = Math.floor(eye.y + 0.5);
        let prevZ = Math.floor(eye.z + 0.5);

        for (let t = 0.2; t <= maxDist; t += 0.08) {
            const bx = Math.floor(eye.x + dir.x * t + 0.5);
            const by = Math.floor(eye.y + dir.y * t + 0.5);
            const bz = Math.floor(eye.z + dir.z * t + 0.5);
            const key = keyOf(bx, by, bz);
            if (worldMap.has(key)) {
                return { bx, by, bz, px: prevX, py: prevY, pz: prevZ, type: worldMap.get(key) };
            }
            prevX = bx;
            prevY = by;
            prevZ = bz;
        }
        return null;
    };
}
