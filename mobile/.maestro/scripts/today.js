// Today's row in the attendance list (day of the month from the host clock; the e2e shift is for today). The whole
// regex is built here: Maestro cannot mix ${...} with a "{2}" quantifier in one selector.
var row = '[A-Za-z]+, ' + new Date().getDate() + ', Bonanjo Tower, ';
output.checkedInRow = row + '[0-9]{2}:[0-9]{2} .*';
output.absentRow = row + 'No check-in.*';
