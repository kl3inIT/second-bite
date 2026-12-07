// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:freezed_annotation/freezed_annotation.dart';

import 'report_key_body.dart';

part 'report_keys_output_body.freezed.dart';
part 'report_keys_output_body.g.dart';

@Freezed()
abstract class ReportKeysOutputBody with _$ReportKeysOutputBody {
  const factory ReportKeysOutputBody({
    /// Every report key, the newest first
    required List<ReportKeyBody>? items,
  }) = _ReportKeysOutputBody;

  factory ReportKeysOutputBody.fromJson(Map<String, Object?> json) =>
      _$ReportKeysOutputBodyFromJson(json);
}
