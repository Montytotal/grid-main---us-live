<?php
// Included by latest-balance.php. Intercept the regional reader's I/O in this process only.
namespace KateMorley\Grid\Data;

require __DIR__ . '/../classes/Data/DataException.php';
require __DIR__ . '/../classes/Data/EiaHttp.php';
require __DIR__ . '/../classes/Data/EiaRegionData.php';

function file_get_contents($url, $includePath, $context) {
    global $requests, $responses;
    parse_str(parse_url($url, PHP_URL_QUERY), $params);
    $requests[] = $params;
    return array_shift($responses);
}

function sleep($seconds) {
    check($seconds === 2, 'Unexpected recovery delay');
}

function error_log($message) {
    check(!str_contains($message, 'private-fixture') && !str_contains($message, '://'), 'Unsafe log');
}

putenv('EIA_API_KEY=private-fixture');
foreach ([408, 500, 502, 503, 504] as $status) {
    check(EiaRegionData::canRecover(["HTTP/1.1 $status Unavailable"]), 'Missed temporary failure');
}
foreach ([200, 400, 401, 403, 404, 429] as $status) {
    $headers = ['HTTP/1.1 302 Found', "HTTP/2 $status", 'X-Reason: private-fixture'];
    check(!EiaRegionData::canRecover($headers), 'Retried permanent error or rate limit');
    check(EiaHttp::failureDetail($headers) === " (HTTP $status)", 'Unexpected detail');
}

$valid = json_encode(['response' => ['data' => [
    ['period' => $recent, 'type' => 'D', 'value' => '490000'],
    ['period' => $recent, 'type' => 'NG', 'value' => '490000'],
    ['period' => $recent, 'type' => 'TI', 'value' => '0'],
]]]);
foreach ([[$valid], [false, $valid], [false, false], ['private-fixture'], ['{"response":{"data":[{}]}}']] as $case) {
    $requests = [];
    $responses = $case;
    try {
        $sample = EiaRegionData::fetchSample();
        check(end($case) === $valid, 'Invalid response accepted');
        $result = UsLatestOperations::buildFromRows($sample)['latest']['balance'];
        check($result['time'] === $recent && $result['net_imports'] === 0.0, 'Wrong recovered hour');
    } catch (DataException $e) {
        check(end($case) !== $valid, 'Valid sample rejected');
        $detail = EiaRegionData::balanceFailure(['error' => $e->getMessage()]);
        check(!str_contains($detail, 'private-fixture') && $detail !== 'EIA US48 processing failed', 'Lost safe reason');
    }
    check(count($requests) === count($case), 'Incorrect request count');
    if (count($requests) === 2) {
        check($requests[0]['length'] === '5000' && $requests[1]['length'] === '1008', 'Sample size');
        $requests[0]['length'] = '1008';
        check($requests[0] === $requests[1], 'Changed source or series');
    }
}
check(EiaRegionData::balanceFailure(['error' => 'Failed to read EIA regional operating data (HTTP 503)'])
    === 'EIA US48 request failed (HTTP 503)', 'Lost HTTP status');
check(EiaRegionData::balanceFailure(['error' => "private-fixture\nHTTP 403"])
    === 'EIA US48 processing failed', 'Unsafe exception detail');
check(str_contains(EiaRegionData::balanceFailure(['row_count' => 7]), '7 regional rows'), 'Lost row count');
echo "Passed US48 recovery, failure classification and safe diagnostics.\n";
