import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import toast from "react-hot-toast";

import Pagination from "@/components/common/Pagination";
import {
  getAdminProducts,
  getCategories,
  setBulkDiscount,
  setProductDiscount,
} from "@/services/product.service";

const PAGE_SIZE = 20;
const MAX_DISCOUNT = 90;

const formatPrice = (value) => `₹${Number(value).toLocaleString("en-IN")}`;

// Price after discount, same rounding as the server
const priceAfterDiscount = (price, discount) =>
  Math.round(price * (1 - (Number(discount) || 0) / 100));

const isValidDiscount = (value) => {
  const number = Number(value);

  return (
    value !== "" &&
    Number.isInteger(number) &&
    number >= 0 &&
    number <= MAX_DISCOUNT
  );
};

const inputClass =
  "w-24 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#0B57D0] focus:ring focus:ring-[#0B57D0]/20";

const Discounts = () => {
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    totalPages: 1,
    total: 0,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Discount typed in each row but not saved yet: { [productId]: "15" }
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);

  // Bulk discount form
  const [categories, setCategories] = useState([]);
  const [bulkScope, setBulkScope] = useState("all");
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkDiscount, setBulkDiscountValue] = useState("");
  const [applyingBulk, setApplyingBulk] = useState(false);

  // Bumping this reloads the current page (after a bulk change)
  const [reloadKey, setReloadKey] = useState(0);

  const fetchProducts = useCallback(async () => {
    try {
      const data = await getAdminProducts({
        page,
        limit: PAGE_SIZE,
        search: appliedSearch,
      });

      setProducts(data.products);
      setPagination(data.pagination);
      setDrafts({});
    } catch (error) {
      console.error(error);
      toast.error("Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [page, appliedSearch]);

  useEffect(() => {
    const loadProducts = async () => {
      await fetchProducts();
    };

    loadProducts();
  }, [fetchProducts, reloadKey]);

  useEffect(() => {
    const loadCategories = async () => {
      const data = await getCategories();

      setCategories(data);
    };

    loadCategories();
  }, []);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  };

  const handleSave = async (product) => {
    const value = drafts[product._id];

    if (!isValidDiscount(value)) {
      toast.error(`Enter a whole number between 0 and ${MAX_DISCOUNT}`);
      return;
    }

    try {
      setSavingId(product._id);

      const response = await setProductDiscount(product._id, Number(value));

      setProducts((previous) =>
        previous.map((item) =>
          item._id === product._id ? response.data : item,
        ),
      );

      setDrafts((previous) => {
        const next = { ...previous };
        delete next[product._id];
        return next;
      });

      toast.success(response.message);
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to update discount",
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkApply = async (event) => {
    event.preventDefault();

    if (!isValidDiscount(bulkDiscount)) {
      toast.error(`Enter a whole number between 0 and ${MAX_DISCOUNT}`);
      return;
    }

    if (bulkScope === "category" && !bulkCategory) {
      toast.error("Choose a category");
      return;
    }

    const target =
      bulkScope === "all" ? "ALL products" : `all "${bulkCategory}" products`;

    if (
      !window.confirm(
        `Set a ${Number(bulkDiscount)}% discount on ${target}? This replaces their current discounts.`,
      )
    ) {
      return;
    }

    try {
      setApplyingBulk(true);

      const response = await setBulkDiscount({
        scope: bulkScope,
        category: bulkScope === "category" ? bulkCategory : undefined,
        discountPercent: Number(bulkDiscount),
      });

      toast.success(response.message);
      setReloadKey((key) => key + 1);
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to apply discount",
      );
    } finally {
      setApplyingBulk(false);
    }
  };

  if (loading) {
    return (
      <section className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#0B57D0] border-t-transparent" />
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Discounts</h1>

        <p className="mt-1 text-gray-500">
          Set how much discount each product gets. Customers see and pay the
          discounted price everywhere in the store.
        </p>
      </div>

      {/* Bulk discount */}

      <form
        onSubmit={handleBulkApply}
        className="mb-8 rounded-xl border bg-white p-5 shadow-sm"
      >
        <h2 className="text-lg font-semibold">Apply to many products</h2>

        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-700">Apply to</span>

            <select
              value={bulkScope}
              onChange={(e) => setBulkScope(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">All products</option>
              <option value="category">One category</option>
            </select>
          </label>

          {bulkScope === "category" && (
            <label className="text-sm">
              <span className="mb-1 block font-medium text-gray-700">
                Category
              </span>

              <select
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select category</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-700">
              Discount %
            </span>

            <input
              type="number"
              min="0"
              max={MAX_DISCOUNT}
              step="1"
              value={bulkDiscount}
              onChange={(e) => setBulkDiscountValue(e.target.value)}
              placeholder="0 - 90"
              className={inputClass}
            />
          </label>

          <button
            type="submit"
            disabled={applyingBulk}
            className="rounded-lg bg-[#0B57D0] px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {applyingBulk ? "Applying..." : "Apply"}
          </button>
        </div>

        <p className="mt-3 text-xs text-gray-500">
          Enter 0 to remove the discount from the selected products.
        </p>
      </form>

      {/* Search */}

      <form onSubmit={handleSearch} className="mb-4 flex max-w-md gap-2">
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or category"
            className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#0B57D0] focus:ring focus:ring-[#0B57D0]/20"
          />
        </div>

        <button
          type="submit"
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-100"
        >
          Search
        </button>
      </form>

      <p className="mb-3 text-sm text-gray-500">
        {pagination.total} products
      </p>

      {/* Products table */}

      <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="border-b bg-gray-50">
            <tr>
              <th className="px-5 py-4 text-left font-semibold">Product</th>
              <th className="px-5 py-4 text-left font-semibold">Original price</th>
              <th className="px-5 py-4 text-left font-semibold">Discount %</th>
              <th className="px-5 py-4 text-left font-semibold">Customer pays</th>
              <th className="px-5 py-4 text-left font-semibold">Action</th>
            </tr>
          </thead>

          <tbody className="divide-y">
            {products.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-gray-500">
                  No products found.
                </td>
              </tr>
            )}

            {products.map((product) => {
              const draft = drafts[product._id];
              const value = draft ?? String(product.discountPercent || 0);
              const valid = isValidDiscount(value);
              const changed =
                draft !== undefined &&
                Number(draft) !== (product.discountPercent || 0);

              return (
                <tr key={product._id} className="hover:bg-gray-50">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <img
                        src={product.images?.[0]?.url || ""}
                        alt={product.name}
                        className="h-12 w-12 rounded-lg object-contain"
                      />

                      <div>
                        <p className="max-w-xs truncate font-medium">
                          {product.name}
                        </p>

                        <p className="text-xs text-gray-500">
                          {product.category}
                          {!product.isActive && " · Inactive"}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-5 py-4 font-medium">
                    {formatPrice(product.price)}
                  </td>

                  <td className="px-5 py-4">
                    <input
                      type="number"
                      min="0"
                      max={MAX_DISCOUNT}
                      step="1"
                      value={value}
                      onChange={(e) =>
                        setDrafts((previous) => ({
                          ...previous,
                          [product._id]: e.target.value,
                        }))
                      }
                      className={`${inputClass} ${
                        valid ? "" : "border-red-400"
                      }`}
                    />
                  </td>

                  <td className="px-5 py-4">
                    <span className="font-semibold text-gray-900">
                      {formatPrice(
                        valid
                          ? priceAfterDiscount(product.price, value)
                          : product.price,
                      )}
                    </span>

                    {valid && Number(value) > 0 && (
                      <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-600">
                        {Number(value)}% OFF
                      </span>
                    )}
                  </td>

                  <td className="px-5 py-4">
                    <button
                      type="button"
                      disabled={!changed || !valid || savingId === product._id}
                      onClick={() => handleSave(product)}
                      className="rounded-lg bg-[#0B57D0] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {savingId === product._id ? "Saving..." : "Save"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Pagination
        page={pagination.page}
        totalPages={pagination.totalPages}
        onPageChange={setPage}
      />
    </section>
  );
};

export default Discounts;
