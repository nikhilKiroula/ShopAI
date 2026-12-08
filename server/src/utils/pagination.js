const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;

const parsePagination = (query, defaultLimit = DEFAULT_LIMIT) => {
    const page = Math.max(parseInt(query.page, 10) || 1, 1);
    const limit = Math.min(
        Math.max(parseInt(query.limit, 10) || defaultLimit, 1),
        MAX_LIMIT
    );

    return { page, limit, skip: (page - 1) * limit };
};

const buildPagination = ({ page, limit }, total) => ({
    page,
    limit,
    total,
    totalPages: Math.max(Math.ceil(total / limit), 1),
});

export { parsePagination, buildPagination };
