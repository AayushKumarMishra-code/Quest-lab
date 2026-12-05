/** Requests are never automatically re-submitted: recover authoritative state first. */
export async function requestJson(route, body, fetcher = fetch) {
  let response;
  try {
    response = await fetcher(route, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(58_000),
    });
  } catch {
    throw new Error(
      "Connection interrupted. Checking your saved progress; your answer will not be submitted twice.",
    );
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw Object.assign(
      new Error(
        "The server returned an unreadable response. Please try again.",
      ),
      { status: response.status },
    );
  }
  if (!response.ok)
    throw Object.assign(new Error(data.error || "Request failed."), {
      status: response.status,
      run: data.run,
    });
  return data;
}
