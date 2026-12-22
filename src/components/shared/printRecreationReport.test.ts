import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRecreationReportHtml, type RecreationReportInput} from './printRecreationReport';

type Activity = RecreationReportInput['activities'][number];

const bowling: Activity = {
	activityDate: '2026-12-01',
	label: 'Bowling',
	place: 'Prairie Lanes',
	note: null,
	status: 'done',
	statusReason: null,
	tookPart: [{id: '1', name: 'Ann Example'}],
	stayedBehind: [{id: '2', name: 'Bob Sample'}],
	recordedByName: 'Sam Staff',
};

const input = (overrides: Partial<RecreationReportInput> = {}): RecreationReportInput => ({
	location: 'Maple House',
	month: '2026-12',
	printedOn: '2026-12-21',
	weeks: [
		{start: '2026-11-29', end: '2026-12-05', status: 'done', reason: null},
		{start: '2026-12-06', end: '2026-12-12', status: 'missed', reason: null},
		{
			start: '2026-12-13',
			end: '2026-12-19',
			status: 'missed',
			reason: {key: 'weather', label: 'Weather', note: 'Snow', recordedByName: 'Sue Super'},
		},
		{start: '2026-12-20', end: '2026-12-26', status: 'not_yet', reason: null},
	],
	activities: [bowling],
	...overrides,
});

test('shows what was done, who went, who did not, and the tally', () => {
	const html = buildRecreationReportHtml(input());
	assert.match(html, /December 2026/);
	assert.match(html, /1 of 3/);
	assert.match(html, /12\/01\/2026<\/td><td><strong>Bowling<\/strong><br \/>Prairie Lanes/);
	assert.match(html, /<td>Ann Example<\/td><td>Bob Sample<\/td>/);
});

test('a missed week says why, or that nobody did', () => {
	const html = buildRecreationReportHtml(input());
	assert.match(html, /Weather: Snow/);
	assert.equal(html.match(/No reason given/g)?.length, 1);
	assert.equal(html.match(/No activity recorded/g)?.length, 3);
});

test('an activity from the neighbouring month still appears in its week', () => {
	const html = buildRecreationReportHtml(
		input({activities: [{...bowling, activityDate: '2026-11-30'}]})
	);
	assert.match(html, /11\/30\/2026/);
});

test('several activities share one week cell, oldest first', () => {
	const html = buildRecreationReportHtml(
		input({
			activities: [
				{...bowling, activityDate: '2026-12-04', label: 'Movies'},
				bowling,
				{...bowling, activityDate: '2026-12-02', label: 'Zoo', status: 'not_done', statusReason: 'Rain'},
			],
		})
	);
	assert.match(html, /rowspan="3"/);
	assert.ok(html.indexOf('Bowling') < html.indexOf('Zoo') && html.indexOf('Zoo') < html.indexOf('Movies'));
	assert.match(html, /Did not happen: Rain/);
});

test('typed text cannot break the page', () => {
	const html = buildRecreationReportHtml(
		input({
			location: '<b>Maple</b>',
			activities: [{...bowling, place: '<script>x</script>', note: 'a & b', tookPart: [{id: '1', name: '<i>'}]}],
		})
	);
	assert.doesNotMatch(html, /<script>|<b>Maple|<i>/);
	assert.match(html, /a &amp; b/);
});
