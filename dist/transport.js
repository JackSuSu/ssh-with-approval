export const MAX_OUTPUT_BYTES = 200_000;
export function buffersToText(chunks) {
    const body = Buffer.concat(chunks);
    if (body.includes(0)) {
        return { text: `[binary output omitted, ${body.length} bytes]`, binary: true };
    }
    return { text: body.toString("utf8"), binary: false };
}
//# sourceMappingURL=transport.js.map