import zlib from 'node:zlib';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let k = 0; k < 8; k += 1) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[i] = c >>> 0;
    }
    return table;
})();

function crc32(buffer) {
    let crc = 0xffffffff;
    for (let i = 0; i < buffer.length; i += 1) {
        crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function findEndOfCentralDirectory(buffer) {
    const min = Math.max(0, buffer.length - 22 - 0xffff);
    for (let offset = buffer.length - 22; offset >= min; offset -= 1) {
        if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) return offset;
    }
    throw new Error('Invalid ZIP archive: missing central directory.');
}

function normalizeEntryName(name) {
    const normalized = String(name || '').replace(/\\/g, '/');
    if (
        !normalized ||
        normalized.startsWith('/') ||
        normalized.includes('\0') ||
        normalized.split('/').some((part) => part === '..')
    ) {
        throw new Error(`Invalid ZIP entry path: ${name}`);
    }
    return normalized;
}

/**
 * Read files from a ZIP archive using the central directory. Supports stored
 * and deflated entries; rejects encrypted entries and enforces size limits so
 * moderator uploads cannot exhaust memory.
 */
export function readZipEntries(
    archive,
    { maxEntries = 6000, maxEntrySize = 40 * 1024 * 1024, maxUncompressedSize = 300 * 1024 * 1024 } = {}
) {
    const buffer = Buffer.isBuffer(archive) ? archive : Buffer.from(archive);
    if (buffer.length < 22) throw new Error('Invalid ZIP archive.');

    const eocd = findEndOfCentralDirectory(buffer);
    const totalEntries = buffer.readUInt16LE(eocd + 10);
    const centralSize = buffer.readUInt32LE(eocd + 12);
    const centralOffset = buffer.readUInt32LE(eocd + 16);

    if (totalEntries === 0xffff || centralOffset === 0xffffffff || centralSize === 0xffffffff) {
        throw new Error('ZIP64 archives are not supported.');
    }
    if (totalEntries > maxEntries) {
        throw new Error(`ZIP archive has too many entries (${totalEntries}).`);
    }
    if (centralOffset + centralSize > buffer.length) {
        throw new Error('Invalid ZIP archive: central directory is out of range.');
    }

    const entries = new Map();
    let totalUncompressed = 0;
    let offset = centralOffset;

    for (let index = 0; index < totalEntries; index += 1) {
        if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
            throw new Error('Invalid ZIP archive: corrupt central directory.');
        }

        const flags = buffer.readUInt16LE(offset + 8);
        const method = buffer.readUInt16LE(offset + 10);
        const expectedCrc = buffer.readUInt32LE(offset + 16);
        const compressedSize = buffer.readUInt32LE(offset + 20);
        const uncompressedSize = buffer.readUInt32LE(offset + 24);
        const nameLength = buffer.readUInt16LE(offset + 28);
        const extraLength = buffer.readUInt16LE(offset + 30);
        const commentLength = buffer.readUInt16LE(offset + 32);
        const localOffset = buffer.readUInt32LE(offset + 42);
        const nameStart = offset + 46;
        const nameEnd = nameStart + nameLength;

        if (nameEnd + extraLength + commentLength > buffer.length) {
            throw new Error('Invalid ZIP archive: truncated central directory entry.');
        }
        if (flags & 0x1) throw new Error('Encrypted ZIP entries are not supported.');

        const name = normalizeEntryName(buffer.subarray(nameStart, nameEnd).toString('utf8'));
        offset = nameEnd + extraLength + commentLength;

        if (name.endsWith('/')) continue;
        if (method !== 0 && method !== 8) {
            throw new Error(`Unsupported ZIP compression method (${method}) for ${name}.`);
        }
        if (uncompressedSize > maxEntrySize || compressedSize > maxEntrySize) {
            throw new Error(`ZIP entry is too large: ${name}`);
        }
        totalUncompressed += uncompressedSize;
        if (totalUncompressed > maxUncompressedSize) {
            throw new Error('ZIP archive expands to more data than allowed.');
        }
        if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
            throw new Error(`Invalid ZIP archive: corrupt local header for ${name}.`);
        }

        const localNameLength = buffer.readUInt16LE(localOffset + 26);
        const localExtraLength = buffer.readUInt16LE(localOffset + 28);
        const dataStart = localOffset + 30 + localNameLength + localExtraLength;
        const dataEnd = dataStart + compressedSize;
        if (dataEnd > buffer.length) {
            throw new Error(`Invalid ZIP archive: truncated data for ${name}.`);
        }

        const compressed = buffer.subarray(dataStart, dataEnd);
        let data;
        if (method === 0) {
            data = Buffer.from(compressed);
        } else {
            try {
                data = zlib.inflateRawSync(compressed, { maxOutputLength: Math.max(1, uncompressedSize) });
            } catch {
                throw new Error(`Could not inflate ZIP entry ${name}.`);
            }
        }

        if (data.length !== uncompressedSize) {
            throw new Error(`ZIP entry size mismatch for ${name}.`);
        }
        if (expectedCrc !== 0 && crc32(data) !== expectedCrc) {
            throw new Error(`ZIP entry checksum mismatch for ${name}.`);
        }

        entries.set(name, data);
    }

    return entries;
}
