import { createLibraryHandlers } from "@/features/library/presentation/library-handlers";
import { libraryContext } from "../../../_server/context";

const handlers = createLibraryHandlers(libraryContext);

export const PATCH = handlers.patchCollection;
export const DELETE = handlers.deleteCollection;
