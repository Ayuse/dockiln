curl --fail-with-body -sS "$DOCKILN_URL/v1/documents" \
  -H "Authorization: Bearer $DOCKILN_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"html":"<h1>Order confirmed</h1><p>Order DK-1042</p>"}'
